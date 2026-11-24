import { describe, expect, it } from 'vitest';
import { mergeBatchOutcomes, remainingBatchText } from './batchCommon';
import { parseImeiList, parseTrackerBatch, summarizeBatch, toBatchItems } from './trackerBatch';

const A = '490154203237518'; const B = '356938035643809';
const ICCID = '8955170000000000011'; const ICCID2 = '8955170000000000029';

describe('parseTrackerBatch', () => {
  it('lê IMEI, ICCID e número separados por espaço, tab, ; ou ,', () => {
    const rows = parseTrackerBatch(`${A} ${ICCID} 84999990001\n${B}\t${ICCID2};(84) 3333-4444`.replace('(84) ', '84'), 'imei_iccid_phone');
    expect(rows.map(row => row.valid)).toEqual([true, true]);
    expect(rows[0]).toMatchObject({ imei: A, iccid: ICCID, phoneNumber: '84999990001' });
    expect(rows[1].phoneNumber).toBe('843333-4444'.replace('-', ''));
  });
  it('ignora linhas em branco mantendo o número da linha original', () => {
    const rows = parseTrackerBatch(`${A}\n\n   \n${B}`, 'imei');
    expect(rows.map(row => row.line)).toEqual([1, 4]);
  });
  it('mensagens em português por linha inválida', () => {
    const rows = parseTrackerBatch(`123\n${A} abc\n${A} ${ICCID} 123\n${A} ${ICCID} 84999990001 extra`, 'imei_iccid_phone');
    expect(rows[0].error).toMatch(/15 dígitos/);
    expect(rows[1].error).toMatch(/ICCID inválido/);
    expect(rows[2].error).toMatch(/DDD/);
    expect(rows[3].error).toMatch(/Muitas colunas/);
  });
  it('marca a segunda ocorrência de IMEI e de ICCID repetidos', () => {
    const rows = parseTrackerBatch(`${A} ${ICCID}\n${A} ${ICCID2}\n${B} ${ICCID}`, 'imei_iccid');
    expect(rows.map(row => row.valid)).toEqual([true, false, false]);
    expect(rows[1].error).toMatch(/IMEI repetido.*linha 1/); expect(rows[2].error).toMatch(/ICCID repetido.*linha 1/);
  });
  it('antecipa IMEI já cadastrado e exige o ICCID quando o formato pede', () => {
    expect(parseTrackerBatch(A, 'imei', { imeis: new Set([A]) })[0].error).toMatch(/já cadastrado/);
    expect(parseTrackerBatch(A, 'imei_iccid')[0].error).toMatch(/Informe o ICCID/);
  });
  it('resume e monta os itens do POST /batch só com as válidas', () => {
    const rows = parseTrackerBatch(`${A} ${ICCID} 84999990001\nlixo`, 'imei_iccid_phone');
    expect(summarizeBatch(rows)).toEqual({ total: 2, valid: 1, invalid: 1 });
    expect(toBatchItems(rows, 'imei_iccid_phone')).toEqual([{ imei: A, iccid: ICCID, phoneNumber: '84999990001' }]);
    expect(toBatchItems(parseTrackerBatch(A, 'imei'), 'imei')).toEqual([{ imei: A }]);
  });
});

describe('parseImeiList', () => {
  it('usa só a primeira coluna e exige IMEI existente', () => {
    const rows = parseImeiList(`${A} resto\n${B}`, new Set([A]));
    expect(rows[0].valid).toBe(true); expect(rows[1].error).toMatch(/não cadastrado/);
  });
});

describe('resultado por linha', () => {
  it('cruza erros do servidor (posição entre as enviadas) e deixa só as falhas no texto', () => {
    const rows = parseTrackerBatch(`${A}\nruim\n${B}`, 'imei');
    const outcomes = mergeBatchOutcomes(rows, [{ row: 2, error: 'IMEI já cadastrado nesta empresa.' }]);
    expect(outcomes.map(item => item.ok)).toEqual([true, false, false]);
    expect(outcomes[2].message).toMatch(/já cadastrado/);
    expect(remainingBatchText(outcomes)).toBe(`ruim\n${B}`);
  });
});
