import { describe, expect, it } from 'vitest';
import { parseChipBatch, parseChipIccidList } from './chipBatch';

const I1 = '8955170000000000011'; const I2 = '8955170000000000029';

describe('parseChipBatch', () => {
  it('aceita ICCID com número opcional e separadores variados', () => {
    const rows = parseChipBatch(`${I1} 84999990001\n${I2};84988880002\n8955170000000000037`);
    expect(rows.map(row => row.valid)).toEqual([true, true, true]);
    expect(rows[0].phoneNumber).toBe('84999990001'); expect(rows[2].phoneNumber).toBeUndefined();
  });
  it('rejeita ICCID curto, número sem DDD, colunas demais e repetidos', () => {
    const rows = parseChipBatch(`123\n${I1} 999\n${I1} 84999990001 x\n${I1}\n${I1}`);
    expect(rows[0].error).toMatch(/ICCID inválido/); expect(rows[1].error).toMatch(/DDD/); expect(rows[2].error).toMatch(/Muitas colunas/);
    expect(rows[3].valid).toBe(true); expect(rows[4].error).toMatch(/repetido.*linha 4/);
  });
  it('antecipa ICCID já cadastrado', () => { expect(parseChipBatch(I1, new Set([I1]))[0].error).toMatch(/já cadastrado/); });
});

describe('parseChipIccidList', () => {
  it('só aceita ICCIDs existentes', () => {
    const rows = parseChipIccidList(`${I1} ignorado\n${I2}`, new Set([I1]));
    expect(rows[0].valid).toBe(true); expect(rows[1].error).toMatch(/não cadastrado/);
  });
});
