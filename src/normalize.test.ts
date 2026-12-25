import { normalize } from './normalize'

it('lowercases and strips accents', () => expect(normalize('Élodie')).toBe('elodie'))
it('collapses interior spaces', () => expect(normalize('  Sara  Example  ')).toBe('sara example'))
it('passes Arabic through', () => expect(normalize('عمر')).toBe('عمر'))
it('handles empty string', () => expect(normalize('')).toBe(''))
