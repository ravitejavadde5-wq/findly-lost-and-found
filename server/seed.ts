import type { Store } from './types'

export const seedStore = (): Store => ({
  reports: [
    { id:'LF-1048', kind:'lost', title:'Silver 13-inch laptop', category:'Laptop', description:'Silver MacBook with a small green sticker near the trackpad.', zone:'Science Library', date:'2026-12-10', time:'14:20', status:'matched', ownerName:'Maya Chen', ownerInitials:'MC', photoTone:'#dce7df', imageUrls:[], privateDetails:{ serial:'C02X8A••••', hiddenMark:'Green fern sticker', phone:'•••-•••-1842', custodyLocation:'Science Library, Desk 2' }, createdAt:'2026-12-10T14:22:00Z' },
    { id:'LF-1047', kind:'found', title:'Silver 13-inch laptop', category:'Laptop', description:'Silver laptop found near the west entrance.', zone:'Science Library', date:'2026-12-10', time:'15:05', status:'matched', ownerName:'Front Desk', ownerInitials:'FD', photoTone:'#d9e4ec', imageUrls:[], privateDetails:{ hiddenMark:'Green fern sticker', chargingPortSide:'Left side', custodyLocation:'Science Library, Desk 2' }, createdAt:'2026-12-10T15:07:00Z' },
    { id:'LF-1046', kind:'lost', title:'Walnut textbook', category:'Textbook', description:'Data Structures textbook with handwritten notes in the margins.', zone:'North Hall', date:'2026-12-09', time:'11:30', status:'open', ownerName:'Noah Williams', ownerInitials:'NW', photoTone:'#eadfcd', imageUrls:[], privateDetails:{ hiddenMark:'Initials “NW” inside front cover', phone:'•••-•••-0921' }, createdAt:'2026-12-09T11:35:00Z' },
    { id:'LF-1045', kind:'found', title:'Student ID card', category:'ID card', description:'Campus ID found beside the ground-floor vending machines.', zone:'Student Union', date:'2026-12-09', time:'16:40', status:'open', ownerName:'Union Desk', ownerInitials:'UD', photoTone:'#e6dfef', imageUrls:[], privateDetails:{ hiddenMark:'Photo has a blue border', custodyLocation:'Student Union, Information Desk' }, createdAt:'2026-12-09T16:42:00Z' },
    { id:'LF-1044', kind:'lost', title:'Cream wireless earbuds', category:'Earbuds', description:'Cream charging case with a blue dot of paint on the lid.', zone:'Arts Building', date:'2026-12-08', time:'09:15', status:'open', ownerName:'Priya Shah', ownerInitials:'PS', photoTone:'#ebe6db', imageUrls:[], privateDetails:{ hiddenMark:'Blue paint dot on lid', phone:'•••-•••-3310' }, createdAt:'2026-12-08T09:18:00Z' },
    { id:'LF-1043', kind:'found', title:'Green nylon backpack', category:'Backpack', description:'Small green daypack with a campus map folded in the front pocket.', zone:'East Quad', date:'2026-12-08', time:'13:10', status:'matched', ownerName:'Campus Safety', ownerInitials:'CS', photoTone:'#ccdcd2', imageUrls:[], privateDetails:{ hiddenMark:'Small camp patch on the left strap', custodyLocation:'East Quad, Campus Safety Desk' }, createdAt:'2026-12-08T13:15:00Z' },
    { id:'LF-1042', kind:'lost', title:'Leather wallet', category:'Wallet', description:'Brown leather bifold with two transit cards and a library receipt.', zone:'Main Commons', date:'2026-12-07', time:'18:05', status:'open', ownerName:'Eli Martin', ownerInitials:'EM', photoTone:'#dfd1bd', imageUrls:[], privateDetails:{ hiddenMark:'Torn right inside seam', phone:'•••-•••-7712' }, createdAt:'2026-12-07T18:09:00Z' },
    { id:'LF-1041', kind:'found', title:'Brass campus keys', category:'Keys', description:'Four keys on a blue felt keyring with a tiny book charm.', zone:'North Hall', date:'2026-12-07', time:'12:25', status:'open', ownerName:'North Hall Desk', ownerInitials:'NH', photoTone:'#e4ded0', imageUrls:[], privateDetails:{ hiddenMark:'Engraved “K” on one key', custodyLocation:'North Hall, Reception' }, createdAt:'2026-12-07T12:28:00Z' }
  ],
  matches: [
    { id:'MT-8821', lostId:'LF-1048', foundId:'LF-1047', score:92, status:'verification', rationale:['Same item category: laptop','Reported within 45 minutes','Shared location: Science Library','Description and size agree'], questions:[{id:'q1',prompt:'What mark or sticker identifies the item?',field:'hiddenMark'},{id:'q2',prompt:'Which side is the charging port on?',field:'chargingPortSide'}], createdAt:'2026-12-10T15:12:00Z' },
    { id:'MT-8818', lostId:'LF-1042', foundId:'LF-1045', score:68, status:'pending', rationale:['Opposing report at a nearby campus hub','Matching item category is ambiguous','No private feature has been confirmed'], questions:[{id:'q1',prompt:'What mark or sticker identifies the item?',field:'hiddenMark'}], createdAt:'2026-12-10T10:20:00Z' },
    { id:'MT-8815', lostId:'LF-1044', foundId:'LF-1041', score:41, status:'rejected', rationale:['Location does not match','Category comparison is weak','No shared identifying feature'], questions:[], createdAt:'2026-12-09T08:10:00Z' }
  ],
  audit: [
    { id:'AU-301', entityId:'MT-8821', action:'Candidate ranked', actor:'Match agent', detail:'Score 92 — confidence: high', at:'2026-12-10T15:12:00Z' },
    { id:'AU-302', entityId:'MT-8821', action:'Verification started', actor:'Maya Chen', detail:'Private questions sent', at:'2026-12-10T15:18:00Z' },
    { id:'AU-303', entityId:'LF-1047', action:'Custody recorded', actor:'Union Desk', detail:'Drop-off location restricted to verified owners', at:'2026-12-10T15:05:00Z' }
  ],
  notifications: [
    { id:'NT-88', title:'Possible match found', body:'A found report may match one of your lost items. Complete private verification for next steps.', unread:true, at:'2026-12-10T15:12:00Z' },
    { id:'NT-87', title:'Answer needed', body:'Complete 2 private ownership checks for match MT-8821.', unread:true, at:'2026-12-10T15:18:00Z' },
    { id:'NT-86', title:'Report published', body:'LF-1048 is now visible to campus moderators.', unread:false, at:'2026-12-10T14:22:00Z' }
  ]
})
