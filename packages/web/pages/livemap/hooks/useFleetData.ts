
import { useState, useEffect, useCallback, useRef } from 'react';
import { storage } from '../../../services/storage';
import { Tag, Vehicle, VehicleCategory, Client, User } from '../../../types';
import { authenticatedFetch } from '../../../services/authenticatedFetch';
import { normalizeCPF } from '@ktag/shared';

const LOAD_ERROR_MESSAGE = 'Não foi possível carregar a frota. Tente novamente.';

export const useFleetData = (user: User | null) => {
  const [tags, setTags] = useState<Tag[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  // Uma única inscrição por usuário: recarregar não cria outra (ver efeito de inscrição abaixo).
  const unsubscribeRef = useRef<(() => void) | null>(null);

  const reload = useCallback(() => {
    setLoadError(null);
    setLoading(true);
    setReloadToken(token => token + 1);
  }, []);

  useEffect(() => {
    let active = true;

    const loadInitialData = async () => {
      try {
        if (user?.role === 'client') {
          const response = await authenticatedFetch('/api/client/fleet');
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.error || 'Falha ao carregar frota.');
          if (!active) return;
          setTags(payload.data.tags || []);
          setVehicles(payload.data.vehicles || []);
          setCategories(payload.data.categories || []);
          setClients([]);
          return;
        }
        const [allTags, allCategories, allClients] = await Promise.all([
          storage.getTags(),
          storage.getCategories(),
          storage.getClients()
        ]);
        if (!active) return;

        setTags(allTags);
        setCategories(allCategories);
        setClients(allClients);

        // Inscrição em tempo real para veículos (recebe atualizações do Cloud Function)
        if (!unsubscribeRef.current) {
          unsubscribeRef.current = storage.subscribeVehicles((allVehicles) => {
            let filteredVehicles = allVehicles;

            if (user?.role === 'client' && user?.cpf) {
              const myClientData = allClients.find(c => normalizeCPF(c.cpf) === normalizeCPF(user.cpf));
              if (myClientData) {
                filteredVehicles = allVehicles.filter(v => v.clientId === myClientData.id);
                setVehicles(filteredVehicles);
              } else {
                setVehicles([]);
              }
            } else {
              setVehicles(allVehicles);
            }
          }, () => {
            // O Firestore encerra a escuta ao falhar: libera a referência para "Tentar novamente" criar outra.
            unsubscribeRef.current = null;
            setLoadError(LOAD_ERROR_MESSAGE);
          });
        }
      } catch {
        if (active) setLoadError(LOAD_ERROR_MESSAGE);
      } finally {
        if (active) setLoading(false);
      }
    };

    if (user) {
      void loadInitialData();
    }

    return () => { active = false; };
  }, [user, reloadToken]);

  // Só desfaz a inscrição ao trocar de usuário ou desmontar; recarregar não a derruba.
  useEffect(() => {
    return () => {
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
    };
  }, [user]);

  return { tags, vehicles, categories, clients, loading, loadError, reload };
};
