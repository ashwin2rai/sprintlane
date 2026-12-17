import { describe, expect, it } from 'vitest'
import { checklistCount, toggleChecklistItem } from '../../src/domain/checklist'

describe('checklists', () => {
  it('ignores checkbox-like text in code', () => {
    const md = '- [x] real\n\n```\n- [ ] fenced\n```\n\n    - [ ] indented\n\n`- [ ] inline`\n'
    expect(checklistCount(md)).toEqual({ done: 1, total: 1 })
  })
  it('handles nested, ordered, starred and quoted items', () => {
    const md = '* [ ] a\n  - [X] b\n1. [ ] c\n\n> - [ ] d'
    expect(checklistCount(md)).toEqual({ done: 1, total: 4 })
    expect(toggleChecklistItem(md, 1)).toBe('* [ ] a\n  - [ ] b\n1. [ ] c\n\n> - [ ] d')
    expect(toggleChecklistItem(md, 3)).toBe('* [ ] a\n  - [X] b\n1. [ ] c\n\n> - [x] d')
  })
  it('changes only the marker, even among duplicates and CRLF', () => {
    const md = 'Intro [ ]\r\n\r\n- [ ] same [ ]\r\n- [ ] same [ ]\r\n'
    expect(toggleChecklistItem(md, 1)).toBe('Intro [ ]\r\n\r\n- [ ] same [ ]\r\n- [x] same [ ]\r\n')
    expect(toggleChecklistItem(md, 9)).toBe(md)
  })
})
