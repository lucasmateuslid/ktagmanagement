
import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Tag as TagIcon, Car, Search, ChevronRight, Truck } from 'lucide-react';
import { MotorcycleIcon } from '../../../components/icons/MotorcycleIcon';
import { Vehicle, VehicleCategory } from '../../../types';
import { formatDistance } from '@ktag/shared';
import { vehicleDivergence } from '../utils/fleetView';
import { vehicleDisplayTagId, vehicleEquipmentKind } from '../utils/vehicleTracking';

const MotionDiv = motion.div as any;

interface SearchDropdownProps {
    isVisible: boolean;
    items: any[];
    fleetLocations: any[];
    clients: any[];
    categories: VehicleCategory[];
    userRole?: string;
    onSelect: (tagId: string) => void;
}

export const SearchDropdown: React.FC<SearchDropdownProps> = ({ isVisible, items, fleetLocations, clients, categories, userRole, onSelect }) => {
    
    const getVehicleIcon = (typeId: string) => {
        const cat = categories.find(c => c.id === typeId);
        if (!cat) return <Car size={20} />;
        
        switch (cat.fipeType) {
            case 'motos': return <MotorcycleIcon size={20} />;
            case 'caminhoes': return <Truck size={20} />;
            default: return <Car size={20} />;
        }
    };

    const getStatusColor = (tagId: string) => {
        const loc = fleetLocations.find(l => l.tagId === tagId);
        if (!loc || !loc.timestamp) return 'bg-zinc-100 dark:bg-zinc-800 text-zinc-400 border-zinc-200 dark:border-zinc-700';
        
        const now = Date.now();
        const diffMs = now - loc.timestamp;
        const diffMin = diffMs / 60000;
        const diffHours = diffMin / 60;

        if (diffMin <= 5) {
            // Verde Claro (Online recente)
            return 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20';
        } else if (diffMin <= 30) {
            // Amarelo (30min a 3h)
            return 'bg-amber-500/10 text-amber-500 border-amber-500/20';
        } else if (diffHours <= 3) {
            // Laranja (3h a 12h)
            return 'bg-orange-500/10 text-orange-500 border-orange-500/20';
        } else {
            // Vermelho (+12h)
            return 'bg-red-500/10 text-red-500 border-red-500/20';
        }
    };

    const getTimeAgoText = (timestamp?: number) => {
        if (!timestamp) return 'Sem conexão';
        const diffMs = Date.now() - timestamp;
        if (diffMs < 0) return 'Agora';
        const diffMins = Math.floor(diffMs / 60000);
        if (diffMins < 60) return `${diffMins}m atrás`;
        const diffHours = Math.floor(diffMins / 60);
        if (diffHours < 24) return `${diffHours}h atrás`;
        const diffDays = Math.floor(diffHours / 24);
        return `${diffDays}d atrás`;
    };

    return (
        <AnimatePresence>
            {isVisible && (
              <MotionDiv initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
                className="absolute left-0 right-0 top-full mt-2 max-h-[min(55dvh,28rem)] w-full overflow-y-auto overflow-x-hidden rounded-2xl border border-zinc-200 bg-white p-2 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 sm:mt-3 sm:rounded-[28px]"
              >
                 {items.length === 0 ? <div className="py-10 text-center text-zinc-400 text-[10px] font-black uppercase tracking-widest opacity-40 italic">Nenhum resultado encontrado</div> : 
                   items.map((item: any) => {
                     // Lógica de Renderização Mista (Veículo vs Tag)
                     if (item.isTag) {
                         // Renderização de TAG SOLTA
                         const loc = fleetLocations.find(l => l.tagId === item.tagId);
                         return (
                            <button key={item.id} onClick={() => onSelect(item.tagId)} className="w-full p-4 flex items-center justify-between hover:bg-zinc-50 dark:hover:bg-white/5 rounded-2xl transition-all group text-left border-l-4 border-transparent hover:border-primary-500">
                                <div className="flex items-center gap-4 min-w-0">
                                    <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border bg-zinc-100 dark:bg-zinc-800 text-zinc-500 border-zinc-200 dark:border-zinc-700">
                                        <TagIcon size={20} />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="text-sm font-black text-zinc-900 dark:text-white uppercase leading-none mb-1">{item.name}</div>
                                        <div className="text-[9px] font-bold text-zinc-400 uppercase tracking-widest truncate">
                                            Serial: {item.serial} • <span className="text-amber-500">ESTOQUE</span> • Atualizado: {getTimeAgoText(loc?.timestamp)}
                                        </div>
                                    </div>
                                </div>
                                <Search size={16} className="text-zinc-300 group-hover:text-primary-500 shrink-0" />
                            </button>
                         );
                     } else {
                         // Renderização de VEÍCULO
                         const v = item as Vehicle;
                         const cliName = clients.find(c => c.id === v.clientId)?.name;
                         const selectedId = vehicleDisplayTagId(v, fleetLocations);
                         const loc = fleetLocations.find(l => l.tagId === selectedId);
                         const equipment = vehicleEquipmentKind(v);
                         const divergence = userRole !== 'client' && v.tagId && v.trackerId ? vehicleDivergence(v, fleetLocations) : null;
                         const divergent = divergence?.state === 'diverged';
                         // Equipamento secundário: a tag (redundância) ou, se a tag assumiu por contingência, o rastreador mudo.
                         const tagTookOver = Boolean(v.trackerId && selectedId === v.tagId);
                         const secondaryId = tagTookOver ? `tracker:${v.trackerId}` : v.tagId;
                         const redundantTag = userRole !== 'client' && v.tagId && v.trackerId ? fleetLocations.find(l => l.tagId === secondaryId && (!l.vehicleId || l.vehicleId === v.id)) : undefined;
                         const equipmentLabel = equipment === 'both' ? 'TAG + RASTREADOR' : equipment === 'tracker' ? 'RASTREADOR' : 'TAG';
                         return (
                            <button key={v.id} onClick={() => onSelect(selectedId)} className="w-full p-4 flex items-center justify-between hover:bg-zinc-50 dark:hover:bg-white/5 rounded-2xl transition-all group text-left">
                                <div className="flex items-center gap-4 min-w-0">
                                    <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${getStatusColor(selectedId)}`}>
                                        {getVehicleIcon(v.type)}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="mb-1 flex flex-wrap items-center gap-2"><span className="text-sm font-black text-zinc-900 dark:text-white uppercase leading-none">{v.plate}</span><span className={`rounded px-1.5 py-0.5 text-[8px] font-black tracking-wide ${equipment === 'tag' ? 'bg-amber-500/10 text-amber-600' : equipment === 'tracker' ? 'bg-sky-500/10 text-sky-600' : 'bg-violet-500/10 text-violet-600'}`}>{equipmentLabel}</span></div>
                                        <div className="text-[9px] font-bold text-zinc-400 uppercase tracking-widest truncate">
                                            {v.model} {cliName && userRole !== 'client' ? `• ${cliName}` : ''} • Posição por {selectedId.startsWith('tracker:') ? 'rastreador' : 'tag'} • {getTimeAgoText(loc?.timestamp)}{redundantTag && (tagTookOver ? ` • Rastreador sem comunicar ${getTimeAgoText(redundantTag.timestamp)}` : ` • Tag (redundância) ${getTimeAgoText(redundantTag.timestamp)}`)}
                                            {divergent && <span className="ml-1 text-danger"> • Divergência {formatDistance(divergence.distanceM!)}</span>}
                                        </div>
                                    </div>
                                </div>
                                <ChevronRight size={16} className="text-zinc-300 group-hover:text-primary-500 shrink-0" />
                            </button>
                         );
                     }
                   })
                 }
              </MotionDiv>
            )}
        </AnimatePresence>
    );
};
