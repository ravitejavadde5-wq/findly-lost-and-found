import test from 'node:test'
import assert from 'node:assert/strict'
import { FindlyAiPipeline } from './aiPipeline'
import { GeminiGateway, type GeminiRequest } from './gemini'
import { toPublicMatch } from './verification'
import type { Match, Report } from './types'

const report = (overrides: Partial<Report> = {}): Report => ({
  id:'LF-1',
  kind:'found',
  title:'Silver laptop',
  category:'Laptop',
  description:'Silver laptop with a green fern sticker',
  zone:'Science Library',
  date:'2026-12-10',
  time:'14:10',
  status:'open',
  ownerName:'Campus desk',
  ownerInitials:'CD',
  photoTone:'#ddd',
  imageUrls:[],
  privateDetails:{hiddenMark:'Green fern sticker',custodyLocation:'Private desk'},
  createdAt:'2026-12-10T14:10:00.000Z',
  ...overrides
})

test('missing Gemini key uses local report normalization without making a provider call', async () => {
  let calls = 0
  const gateway = new GeminiGateway(async () => { calls += 1; return '{}' }, () => false)
  const pipeline = new FindlyAiPipeline(gateway)
  const item = report({ title:'Apple silver MacBook', imageUrls:['data:image/png;base64,aGVsbG8='] })

  await pipeline.analyzeReport(item)

  assert.equal(calls, 0)
  assert.equal(item.analysisProvider, 'mock')
  assert.equal(item.visualAttributes?.brand, 'Apple')
  assert.equal(item.visualAttributes?.exactColor, 'silver')
})

test('Gemini ingestion receives the uploaded image and stores structured attributes', async () => {
  let captured: GeminiRequest | undefined
  const gateway = new GeminiGateway(async (request) => {
    captured = request
    return JSON.stringify({
      itemType:'laptop',
      brand:'Example',
      exactColor:'graphite gray',
      visibleMarks:['small blue sticker'],
      textLabels:['Model X'],
      condition:'light surface scratches'
    })
  }, () => true)
  const pipeline = new FindlyAiPipeline(gateway)
  const item = report({
    description:'Silver laptop with a fern sticker. Contact maya@example.edu or 555-123-4567.',
    imageUrls:['data:image/jpeg;base64,aGVsbG8=']
  })

  await pipeline.analyzeReport(item)

  assert.equal(captured?.images?.length, 1)
  assert.equal(captured?.images?.[0].mimeType, 'image/jpeg')
  assert.equal(captured?.images?.[0].data, 'aGVsbG8=')
  assert.match(captured?.prompt || '', /fern sticker/)
  assert.doesNotMatch(captured?.prompt || '', /maya@example\.edu|555-123-4567/)
  assert.deepEqual(item.visualAttributes?.visibleMarks, ['small blue sticker'])
  assert.equal(item.analysisProvider, 'gemini')
})

test('missing Gemini key grades answers using deterministic verification', async () => {
  const gateway = new GeminiGateway(async () => { throw new Error('must not be called') }, () => false)
  const pipeline = new FindlyAiPipeline(gateway)
  const item = report()
  const match: Match = {
    id:'MT-mock',
    lostId:'LF-lost',
    foundId:item.id,
    score:85,
    status:'verification',
    rationale:[],
    questions:[{id:'q1',prompt:'What mark is on the item?',field:'hiddenMark',expectedAnswer:'Green fern sticker'}],
    createdAt:'2026-12-10T14:11:00.000Z'
  }

  const result = await pipeline.gradeAnswers(match, item, {q1:'green fern sticker'})

  assert.equal(result.status, 'verified')
  assert.equal(result.verificationProvider, 'mock')
})

test('Gemini questions keep answer keys private and semantic grading accepts the scored response', async () => {
  let requestNumber = 0
  const gateway = new GeminiGateway(async () => {
    requestNumber += 1
    if (requestNumber === 1) {
      return JSON.stringify({ questions:[
        {field:'brand',prompt:'Which maker is printed on the item?'},
        {field:'exactColor',prompt:'How would you describe the item’s color?'},
        {field:'visibleMarks',prompt:'What distinctive mark can be seen?'}
      ] })
    }
    return JSON.stringify({ scores:[{id:'q1',score:100},{id:'q2',score:90},{id:'q3',score:80}] })
  }, () => true)
  const pipeline = new FindlyAiPipeline(gateway)
  const item = report({
    privateDetails:{hiddenMark:'Green fern sticker'},
    visualAttributes:{
      itemType:'laptop',
      brand:'Example',
      exactColor:'graphite gray',
      visibleMarks:['small blue sticker'],
      textLabels:['Model X'],
      condition:'light surface scratches'
    }
  })
  const generated = await pipeline.buildVerificationQuestions(item, 'ai-q')
  const match: Match = {
    id:'MT-ai',
    lostId:'LF-lost',
    foundId:item.id,
    score:93,
    status:'verification',
    rationale:['Brand appearance appears consistent'],
    questions:generated.map((question,index)=>({id:`q${index+1}`,...question})),
    createdAt:'2026-12-10T14:11:00.000Z'
  }
  const publicMatch = toPublicMatch(match, item)
  assert.equal(JSON.stringify(publicMatch).includes('graphite gray'), false)
  assert.equal(JSON.stringify(publicMatch).includes('expectedAnswer'), false)

  const result = await pipeline.gradeAnswers(match, item, {
    q1:'Example',
    q2:'dark gray',
    q3:'blue sticker'
  })

  assert.equal(result.status, 'verified')
  assert.equal(result.verificationScore, 90)
  assert.equal(result.verificationProvider, 'gemini')
})

test('Gemini comparison blends semantic score with zone and time without exposing exact marks', async () => {
  let captured: GeminiRequest | undefined
  const gateway = new GeminiGateway(async (request) => {
    captured = request
    return JSON.stringify({ semanticScore:90,reasonCodes:['color','visible_marks'] })
  }, () => true)
  const pipeline = new FindlyAiPipeline(gateway)
  const lost = report({
    id:'LF-lost',
    kind:'lost',
    privateDetails:{},
    imageUrls:['data:image/png;base64,bG9zdA==']
  })
  const found = report({
    id:'LF-found',
    verificationQuestionDrafts:[{field:'hiddenMark',prompt:'What mark distinguishes the item?',expectedAnswer:'Green fern sticker'}],
    imageUrls:['data:image/webp;base64,Zm91bmQ=']
  })

  const [candidate] = await pipeline.rankArrival(lost, [found], '2026-12-10T14:11:00.000Z')

  assert.equal(candidate.score, 93)
  assert.equal(candidate.aiProvider, 'gemini')
  assert.deepEqual(candidate.rationale, [
    'Color appearance appears consistent',
    'Visible marks appear consistent',
    'Same campus zone',
    'Occurred within 30 minutes'
  ])
  assert.equal(JSON.stringify(candidate.rationale).includes('Green fern sticker'), false)
  assert.equal(captured?.images?.length, 2)
})
