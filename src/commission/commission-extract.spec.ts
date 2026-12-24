import { parse } from './commission-extract.service';

describe('the JSON in an answer', () => {
  it('is read with a fence, or real line breaks inside a text', () => {
    expect(parse('```json\n{ "a": "x" }\n```')).toEqual({ a: 'x' });
    expect(parse('{\n  "a": "one\ntwo \\"q\\"",\n  "b": [1]\n}')).toEqual({
      a: 'one\ntwo "q"',
      b: [1],
    });
  });

  it('is null when there is none', () => {
    expect(parse('OK')).toBeNull();
    expect(parse('{ "a": ')).toBeNull();
  });
});
