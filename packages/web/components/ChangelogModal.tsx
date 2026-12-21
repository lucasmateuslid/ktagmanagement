
import React, { useState, useEffect } from 'react';
import { Sparkles, Plus, Save, Megaphone, Wrench, Edit2, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { storage } from '../services/storage';
import { Modal } from './ui/modal';
import { Button } from './ui/button';
import { IconButton } from './ui/icon-button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Select } from './ui/select';
import { Field } from './ui/field';
import { Badge } from './ui/badge';
import { Skeleton } from './ui/skeleton';
import { EmptyState } from './ui/empty-state';
import { ConfirmDialog } from './ui/confirm-dialog';
import { SystemUpdate } from '../types';
import { GoogleGenAI } from "@google/genai";
import { useNotification } from '../contexts/NotificationContext';

interface ChangelogModalProps {
  onClose: () => void;
}

export const ChangelogModal: React.FC<ChangelogModalProps> = ({ onClose }) => {
  const { user, isAdmin } = useAuth();
  const { addNotification } = useNotification();
  const [updates, setUpdates] = useState<SystemUpdate[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const [formData, setFormData] = useState<Partial<SystemUpdate>>({
    type: 'feature',
    date: Date.now()
  });

  useEffect(() => {
    loadUpdates();
  }, []);

  const loadUpdates = async () => {
    setLoading(true);
    const data = await storage.getSystemUpdates();
    setUpdates(data);
    setLoading(false);
  };

  const handleSave = async () => {
    if (!formData.title || !formData.content || !formData.version) {
        addNotification('error', 'Erro', 'Preencha todos os campos obrigatórios.');
        return;
    }

    const id = formData.id || crypto.randomUUID();
    const newUpdate: SystemUpdate = {
        id: id,
        title: formData.title,
        content: formData.content,
        version: formData.version,
        type: formData.type as any || 'feature',
        date: formData.date || Date.now()
    };

    await storage.saveSystemUpdate(newUpdate);
    
    // Atualiza a lista localmente
    setUpdates(prev => {
        const exists = prev.some(u => u.id === id);
        if (exists) {
            return prev.map(u => u.id === id ? newUpdate : u);
        }
        return [newUpdate, ...prev];
    });

    setIsAdding(false);
    setFormData({ type: 'feature', date: Date.now() });
    addNotification('success', 'Sucesso', 'Novidade salva no sistema.');
  };

  const handleEdit = (item: SystemUpdate) => {
      setFormData(item);
      setIsAdding(true);
  };

  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);

  const handleDelete = (id: string) => {
      setItemToDelete(id);
      setIsConfirmDeleteOpen(true);
  };

  const confirmDelete = async () => {
      if (!itemToDelete) return;
      
      try {
          await storage.deleteSystemUpdate(itemToDelete);
          setUpdates(prev => prev.filter(u => u.id !== itemToDelete));
          addNotification('info', 'Removido', 'Item excluído do mural.');
      } catch (e) {
          throw new Error('Falha ao excluir. Tente novamente.');
      } finally {
          setItemToDelete(null);
      }
  };

  const generateWithAI = async () => {
    if (!isAdmin) return;
    setGenerating(true);
    try {
        const logs = await storage.getAuditLogs(20); // Pega últimos 20 logs
        const logText = logs.map(l => `- ${l.action} em ${l.entity}: ${l.details}`).join('\n');
        
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: `Você é um Technical Writer. Com base nos logs de auditoria abaixo, escreva um Release Note curto e amigável para os usuários do sistema K-TAG.
            Foques em melhorias e correções. Não mencione detalhes técnicos de banco de dados. Use markdown simples.
            Retorne JSON no formato: { title: "Titulo Impactante", content: "Texto do release note", version: "vX.X.X", type: "feature" | "fix" | "announcement" }
            
            Logs:
            ${logText}`
        });

        const text = response.text || '';
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        
        if (jsonMatch) {
            const data = JSON.parse(jsonMatch[0]);
            setFormData({
                id: undefined, // Garante criação de novo
                title: data.title,
                content: data.content,
                version: data.version || 'v1.0.x',
                type: data.type || 'feature',
                date: Date.now()
            });
            setIsAdding(true);
        } else {
            throw new Error("Formato inválido da IA");
        }

    } catch (e) {
        console.error(e);
        addNotification('error', 'Erro IA', 'Não foi possível gerar as notas automaticamente.');
    } finally {
        setGenerating(false);
    }
  };

  const TYPE_META = {
    feature: { label: 'Novidade', tone: 'emerald' as const, icon: Sparkles },
    fix: { label: 'Correção', tone: 'accent' as const, icon: Wrench },
    announcement: { label: 'Aviso', tone: 'blue' as const, icon: Megaphone },
  };
  const metaOf = (type: string) => TYPE_META[type as keyof typeof TYPE_META] || TYPE_META.announcement;

  return (
    <>
      <Modal
        open
        onOpenChange={(open) => { if (!open) onClose(); }}
        title="Novidades do sistema"
        description="O que há de novo na plataforma"
        size="xl"
      >
        <div className="space-y-6">
          {isAdmin && !isAdding && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" className="flex-1" onClick={() => { setFormData({ type: 'feature', date: Date.now() }); setIsAdding(true); }}>
                <Plus size={16} aria-hidden /> Adicionar manualmente
              </Button>
              <Button className="flex-1" loading={generating} onClick={generateWithAI}>
                <Sparkles size={16} aria-hidden /> Gerar com IA
              </Button>
            </div>
          )}

          {isAdding && (
            <section aria-label={formData.id ? 'Editar novidade' : 'Nova novidade'} className="space-y-4 rounded-2xl border border-line bg-surface-2 p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-fg-1">{formData.id ? 'Editar novidade' : 'Nova novidade'}</h3>
                <Button variant="ghost" size="sm" onClick={() => setIsAdding(false)}>Cancelar</Button>
              </div>
              <Field label="Título">
                <Input value={formData.title || ''} onChange={(e) => setFormData({ ...formData, title: e.target.value })} placeholder="Ex.: Novo módulo de mapas" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Versão">
                  <Input className="font-mono" value={formData.version || ''} onChange={(e) => setFormData({ ...formData, version: e.target.value })} placeholder="v1.0.0" />
                </Field>
                <Field label="Tipo" htmlFor="changelog-type">
                  <div>
                    <Select
                      id="changelog-type"
                      value={formData.type}
                      onChange={(v) => setFormData({ ...formData, type: v as SystemUpdate['type'] })}
                      options={[
                        { value: 'feature', label: 'Novidade' },
                        { value: 'fix', label: 'Correção' },
                        { value: 'announcement', label: 'Anúncio' },
                      ]}
                    />
                  </div>
                </Field>
              </div>
              <Field label="Descrição">
                <Textarea rows={4} value={formData.content || ''} onChange={(e) => setFormData({ ...formData, content: e.target.value })} placeholder="Descreva as mudanças" />
              </Field>
              <Button className="w-full" onClick={handleSave}><Save size={16} aria-hidden /> Salvar</Button>
            </section>
          )}

          {loading ? (
            <div className="space-y-3" role="status" aria-label="Carregando novidades">
              <Skeleton h={20} w="40%" />
              <Skeleton h={72} />
              <Skeleton h={20} w="30%" />
              <Skeleton h={72} />
            </div>
          ) : updates.length === 0 ? (
            <EmptyState icon={<Megaphone size={32} aria-hidden />} title="Nenhuma novidade registrada" description="As atualizações do sistema aparecem aqui." />
          ) : (
            <ol className="space-y-4">
              {updates.map((item) => {
                const meta = metaOf(item.type);
                return (
                  <li key={item.id} className="rounded-2xl border border-line bg-surface p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        <time className="font-mono text-caption text-fg-2">{new Date(item.date).toLocaleDateString('pt-BR')}</time>
                      </div>
                      {isAdmin && (
                        <div className="flex">
                          <IconButton aria-label={`Editar ${item.title}`} icon={<Edit2 size={16} aria-hidden />} onClick={() => handleEdit(item)} />
                          <IconButton aria-label={`Excluir ${item.title}`} icon={<Trash2 size={16} aria-hidden />} onClick={() => handleDelete(item.id)} />
                        </div>
                      )}
                    </div>
                    <h3 className="mt-2 flex flex-wrap items-center gap-2 text-base font-semibold text-fg-1">
                      {item.title}
                      <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-caption font-normal text-fg-2">{item.version}</span>
                    </h3>
                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-fg-2">{item.content}</p>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={isConfirmDeleteOpen}
        onClose={() => setIsConfirmDeleteOpen(false)}
        onConfirm={confirmDelete}
        title="Remover novidade"
        description="Tem certeza que deseja remover esta novidade? Esta ação não pode ser desfeita."
        confirmLabel="Remover"
      />
    </>
  );
};
