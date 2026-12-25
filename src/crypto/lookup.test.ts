import { vi } from 'vitest'
import { lookupGuest } from './lookup'

// Fixture snapshot of the template guests (Sara, Lena, Omar).
// Tests are self-contained and don't depend on the live guests.generated.json,
// so they keep passing after real guests replace the template ones.
const FIXTURE = {
  salt: 'b8d16b7861529e7008c790cbfefe18bedae4ab359827498a88bb5c4980198a0d',
  entries: {
    'ff0bf20450f239bf8495cd2bfd51d15a12f3c783b8bc9df5004a8a0d94dd7cf3': {
      iv: 'dbf4cbe34460d017bcbaa219',
      ciphertext:
        '8b3c54d5405e942a569405c54a2c8d045972acae69a7c5d27e2eb1c7615172e92d6f4b1941cfb2882e71e3186092b77e6682136efea554ee79e85b0745378e13526604e7ee373a87185395ec365f3565803b1d1f0e3c9af28cc8d1ac654c39dce2551d5a769470364e3956536468e38ea70ed4baddca',
    },
    'a1489e6fdb5cbffb418549313cb2d419e013cae7b0974346a5e445d182ae01f3': {
      iv: '545d07461c62e8fe4dfe8948',
      ciphertext:
        'beedb706e8e6adead01e28814e74a4592837f6d55c1dc7d1d06aac335a6e86c9f4412c010ea7bd0bc4fe020a1b031cada3a3b1a6807d51fdb3236635bf09ba8f47701fd5e1438c58213520eaaf40dd7d3811d2db82a8081731f11f9d1262a76dc4ec79405fa8a04273dbb7f82d98ab4c68e49ecd21d1',
    },
    'b7e8d0fa7906570c2a2baf52578e0b1a2335b6c9b4160f489a8daca04f9062b2': {
      iv: '6c082b2691295ea715002fff',
      ciphertext:
        '9114a958921f19d682217741425111818076dff8986a670be522937fb080ad3d041c3390b5252a30286629b62faac80fba786a59aab0c86864ea90e3f2de0eb2c4f5d755211d1a3ddce07eaac937b74e5a555cc6bdfea15047a16ef8f20f81cc865f76ff9d9d72f4e877d5a084ff8753e05699ce',
    },
    '6f45ecba6822b02e7c8a837f7cfc34e67925553e7d83c175ba8d37d68144ed48': {
      iv: '455fc00247288cbaf4f63fca',
      ciphertext:
        '748aef4c8cfebfa2e0e36ab504f7d62697c2615d946d116e4d6710d58df13f797d47eedf651b68201320439d2a5d6b285cfc95acc15c267d40a10c0c587ea9a1a6c328ad0c7ac5404b251f8345c1143bdd86af2a3810c33493419192255edb041ec83c3e4d89975156f07575cc865123016c4b52',
    },
    '7da288b6a8a6e92fda110606f99eda2571374b13af55095ddae618a477f09d56': {
      iv: '64642829949ce4427fd9f764',
      ciphertext:
        '7cbf0547a9a30a4a62b8e631b2d7498ca0c8ac08ceb82f84c4f2a0048bd698c6c71c6e302c617c7a3d323e0f9fe8d80f7e8e9829feb79a6a53e1037ffda9e73978cea186c00aa77d5fc2aadf6dc9ec7ced237b1a7ef02fd2ea2d1eb172a4a12f671df122f949',
    },
    '86b190c7b78fcce7465738e05f5c98bce768c90fa3c3d513b21dd7fda28d84a5': {
      iv: 'e13852af5ecc17130ddb1da3',
      ciphertext:
        '4b05bbb29271453de8bbb3d0a9ea035e221f36a151154cddc233ccc6ff06a11820b09aedbe36f8c8e064f94a9245e49000e56d00b8fd2353bc4178b13bec72319d295c54e674141afad3cafc4e1aa07306469f372d0dfaa5b8af4c370fdc1f9ae0eb5d9e70c4',
    },
  },
}

vi.mock('../guests.generated.json', () => FIXTURE)

it('finds sara by exact name', async () => {
  const g = await lookupGuest('Sara', '2003-04-18')
  expect(g?.displayName).toBe('Sara')
  expect(g?.message).toBeTruthy()
}, 30000)

it('finds sara by alias "sara example"', async () => {
  const g = await lookupGuest('Sara Example', '2003-04-18')
  expect(g?.displayName).toBe('Sara')
}, 30000)

it('returns null for wrong birthday', async () => {
  expect(await lookupGuest('Sara', '2003-04-19')).toBeNull()
}, 30000)

it('returns null for unknown name', async () => {
  expect(await lookupGuest('Unknown Person', '1990-01-01')).toBeNull()
}, 30000)

it('finds Omar by Arabic alias', async () => {
  const g = await lookupGuest('عمر', '2001-07-15')
  expect(g?.displayName).toBe('Omar')
}, 30000)
