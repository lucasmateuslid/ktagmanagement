import { describe, expect, it } from 'vitest';
import { clampRadius, defaultVehiclePrefs, describeDuration, formatRadius, loadVehiclePrefs, saveVehiclePrefs } from './clientVehiclePrefs';

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
};

describe('escolhas do cliente por veículo', () => {
  it('o raio fica entre 50 m e 5 km e em passos de 10 m', () => {
    expect(clampRadius(10)).toBe(50);
    expect(clampRadius(99999)).toBe(5000);
    expect(clampRadius(333)).toBe(330);
    expect(clampRadius(Number.NaN)).toBe(300);
  });
  it('escreve o raio e a duração em português', () => {
    expect(formatRadius(300)).toBe('300 m');
    expect(formatRadius(1500)).toBe('1,5 km');
    expect(describeDuration(1, 'hours')).toBe('1 hora');
    expect(describeDuration(3, 'months')).toBe('3 meses');
    expect(describeDuration(0, 'days')).toBe('1 dia');
  });
  it('guarda e devolve a âncora e os alertas de cada veículo, sem misturar', () => {
    const storage = memory();
    const prefs = defaultVehiclePrefs();
    prefs.anchor = { enabled: true, radiusM: 500, action: 'notify_block', centerLat: -5.8, centerLon: -35.2, centerLabel: 'Rua A', savedAt: 5 };
    prefs.alerts.offline = true;
    expect(saveVehiclePrefs('v1', prefs, storage)).toBe(true);
    expect(loadVehiclePrefs('v1', storage)).toEqual(prefs);
    expect(loadVehiclePrefs('v2', storage)).toEqual(defaultVehiclePrefs());
  });
  it('valor estragado no armazenamento volta ao padrão', () => {
    const storage = memory();
    storage.setItem('monitora360:veiculo:v1', '{"anchor":{"radiusM":"abc","action":"x"},"alerts":{"speed":"sim"}}');
    const prefs = loadVehiclePrefs('v1', storage);
    expect(prefs.anchor).toMatchObject({ enabled: false, radiusM: 300, action: 'notify' });
    expect(prefs.alerts.speed).toBe(false);
    storage.setItem('monitora360:veiculo:v1', 'não é json');
    expect(loadVehiclePrefs('v1', storage)).toEqual(defaultVehiclePrefs());
  });
});
