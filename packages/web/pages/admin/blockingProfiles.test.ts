import { describe, expect, it } from 'vitest';
import { filterModels, formFromProfile, formToBody, isSavedDraft, profileStatus, trackersText, type ModelRow } from './blockingProfiles';

const profile = { approved: false, block: { type: 'engineStop', attributes: { a: 1, b: 2 } }, unblock: { type: 'engineResume', attributes: {} } };
const rows: ModelRow[] = [
  { modelId: 'concox-j16', manufacturer: 'Concox', name: 'J16', protocol: 'gt06', trackers: 3, profile: { ...profile, approved: true } },
  { modelId: 'trackerking-ec33', manufacturer: 'TrackerKing', name: 'EC33', protocol: 'gt06', trackers: 0, profile: null },
  { modelId: 'jimi-iot-vl03', manufacturer: 'Jimi IoT', name: 'VL03', protocol: 'gt06', trackers: 1, profile },
];

describe('blockingProfiles', () => {
  it('classifica homologado, rascunho e sem perfil', () => {
    expect(rows.map(profileStatus)).toEqual(['approved', 'none', 'draft']);
  });

  it('filtra por situação e por texto (fabricante, modelo ou protocolo)', () => {
    expect(filterModels(rows, '', 'draft').map(r => r.modelId)).toEqual(['jimi-iot-vl03']);
    expect(filterModels(rows, 'tracker king'.replace(' ', ''), 'all').map(r => r.modelId)).toEqual(['trackerking-ec33']);
    expect(filterModels(rows, 'GT06', 'all')).toHaveLength(3);
  });

  it('o formulário recém-salvo é igual ao perfil, mesmo com atributos em outra ordem', () => {
    const form = formFromProfile(profile);
    expect(isSavedDraft(form, profile)).toBe(true);
    expect(isSavedDraft({ ...form, blockAttributes: '{"b":2,"a":1}' }, profile)).toBe(true);
  });

  it('qualquer mudança no formulário exige salvar de novo antes de homologar', () => {
    const form = formFromProfile(profile);
    expect(isSavedDraft({ ...form, blockType: 'custom' }, profile)).toBe(false);
    expect(isSavedDraft({ ...form, unblockAttributes: '{"x":1}' }, profile)).toBe(false);
    expect(isSavedDraft(form, null)).toBe(false);
    expect(isSavedDraft({ ...form, blockAttributes: '{quebrado' }, profile)).toBe(false);
  });

  it('atributos que não são objeto JSON dão erro legível', () => {
    const form = formFromProfile(null);
    expect(() => formToBody({ ...form, blockAttributes: '[1]' }, false)).toThrow(/objeto JSON/);
    expect(() => formToBody({ ...form, unblockAttributes: 'x' }, false)).toThrow(/JSON válido/);
    expect(formToBody(form, true)).toEqual({ approved: true, block: { type: 'engineStop', attributes: {} }, unblock: { type: 'engineResume', attributes: {} } });
  });

  it('texto de rastreadores', () => {
    expect([0, 1, 4].map(trackersText)).toEqual(['Nenhum rastreador', '1 rastreador', '4 rastreadores']);
  });
});
