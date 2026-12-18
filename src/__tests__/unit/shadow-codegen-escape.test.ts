/**
 * Security unit tests ensuring numeric shadowBlur and shadowOffset values
 * cannot inject arbitrary JavaScript into generated Paper.js code.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';

describe('generateShadowCode numeric sanitization', () => {
  it('preserves numeric shadowBlur and tuple/object shadowOffset coordinates', () => {
    const tupleCode = codeGenerator.generateCreateItem({
      itemType: 'rectangle',
      position: { x: 100, y: 100 },
      properties: {
        width: 120,
        height: 80,
        shadowColor: '#000000',
        shadowBlur: 12.5,
        shadowOffset: [4, 8],
      },
    } as never);
    expect(tupleCode).toContain('.shadowBlur = 12.5;');
    expect(tupleCode).toContain('.shadowOffset = new paper.Point(4, 8);');

    const batchCode = codeGenerator.generateAgentBatchExecute({
      operations: [
        {
          type: 'create',
          itemType: 'rectangle',
          position: [100, 100],
          properties: {
            width: 120,
            height: 80,
            shadowColor: '#000000',
            shadowBlur: 6,
            shadowOffset: { x: -3, y: 6.5 },
          },
        },
      ],
    } as never);
    expect(batchCode).toContain('.shadowOffset = new paper.Point(-3, 6.5);');
  });

  it('prevents JavaScript injection via string shadowOffset or shadowBlur payloads', () => {
    const craftedCreate = codeGenerator.generateCreateItem({
      itemType: 'rectangle',
      position: { x: 100, y: 100 },
      properties: {
        width: 120,
        height: 80,
        shadowColor: '#000000',
        shadowBlur: '10; alert(1)',
        shadowOffset: { x: '0); alert(1); //', y: 4 },
      },
    } as never);
    expect(craftedCreate).not.toContain('alert(1)');
    expect(craftedCreate).not.toContain('.shadowBlur = 10; alert(1)');
    expect(craftedCreate).toContain('.shadowOffset = new paper.Point(0, 4);');

    const craftedTuple = codeGenerator.generateCreateItem({
      itemType: 'rectangle',
      position: { x: 100, y: 100 },
      properties: {
        width: 120,
        height: 80,
        shadowOffset: ['1); evil()', '2'],
      },
    } as never);
    expect(craftedTuple).not.toContain('evil()');
    expect(craftedTuple).toContain('.shadowOffset = new paper.Point(0, 2);');
  });
});
