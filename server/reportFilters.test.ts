import test from 'node:test'
import assert from 'node:assert/strict'
import { filterReports } from '../src/reportFilters'

const reports = [
  {id:'R1',kind:'lost',category:'Laptop',zone:'North Hall',date:'2026-12-10',title:'Silver laptop',description:'Fern sticker'},
  {id:'R2',kind:'found',category:'Wallet',zone:'Student Union',date:'2026-12-09',title:'Brown wallet',description:'Leather bifold'}
]

test('zone and occurred-date filters narrow the feed independently and together', () => {
  assert.deepEqual(filterReports(reports,{zone:'North Hall'}).map((report)=>report.id),['R1'])
  assert.deepEqual(filterReports(reports,{date:'2026-12-09'}).map((report)=>report.id),['R2'])
  assert.deepEqual(filterReports(reports,{zone:'North Hall',date:'2026-12-09'}),[])
})
