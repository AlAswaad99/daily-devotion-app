import { describe, expect, it } from 'vitest'
import { parsePosition } from '../src/lib/read-position'

describe('parsePosition', () => {
  it('reads a stored place', () => {
    expect(parsePosition('{"book":19,"chapter":23,"verse":4}')).toEqual({ book: 19, chapter: 23, verse: 4 })
  })

  it('forgets anything that is not a real place', () => {
    for (const raw of [null, '', 'nope', '{}', '{"book":0,"chapter":1,"verse":1}', '{"book":67,"chapter":1,"verse":1}',
      '{"book":1,"chapter":0,"verse":1}', '{"book":1,"chapter":1,"verse":0}', '{"book":"1","chapter":1,"verse":1}']) {
      expect(parsePosition(raw), String(raw)).toBeNull()
    }
  })
})
