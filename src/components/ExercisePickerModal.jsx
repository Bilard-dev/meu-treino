import React, { useState, useMemo } from 'react';
import { supabase } from '../supabaseClient';
import {
  Search, X, Plus, Check, ChevronDown, ChevronRight, Dumbbell
} from 'lucide-react';
import { getCachedData, setCachedData, isOnline } from '../offlineStorage';

const MUSCLE_ORDER = [
  'Peito',
  'Costas',
  'Pernas',
  'Ombros',
  'Bíceps',
  'Tríceps',
  'Abdômen'
];

const MUSCLE_COLORS = {
  Peito: 'bg-rose-500/15 text-rose-300 border-rose-500/25',
  Costas: 'bg-sky-500/15 text-sky-300 border-sky-500/25',
  Pernas: 'bg-amber-500/15 text-amber-300 border-amber-500/25',
  Ombros: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/25',
  Bíceps: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25',
  Tríceps: 'bg-purple-500/15 text-purple-300 border-purple-500/25',
  Abdômen: 'bg-teal-500/15 text-teal-300 border-teal-500/25'
};

function normalizeText(str) {
  return (str || '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function getTypeBadge(type) {
  if (type === 'machine') {
    return {
      label: '⚙️ Máquina / Polia',
      cls: 'bg-amber-500/10 text-amber-300 border-amber-500/20'
    };
  }
  if (type === 'bodyweight') {
    return {
      label: '🤸 Peso Corporal',
      cls: 'bg-purple-500/10 text-purple-300 border-purple-500/20'
    };
  }
  return {
    label: '🏋️ Peso Livre',
    cls: 'bg-blue-500/10 text-blue-300 border-blue-500/20'
  };
}

/**
 * Modal organizado de seleção e cadastro rápido de exercícios,
 * agrupado por grupamento muscular, com busca e filtro rápido.
 */
export default function ExercisePickerModal({
  exercises = [],
  selectedExerciseIds = [],
  profileId,
  title = 'Adicionar Exercício',
  onSelect,
  onExerciseCreated,
  onClose
}) {
  const [search, setSearch] = useState('');
  const [selectedMuscle, setSelectedMuscle] = useState('Todos');
  const [collapsedGroups, setCollapsedGroups] = useState({});

  // Estado para cadastro rápido recolhível
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMuscle, setNewMuscle] = useState('Peito');
  const [newType, setNewType] = useState('machine');
  const [creating, setCreating] = useState(false);

  const selectedIdsSet = useMemo(
    () => new Set(selectedExerciseIds),
    [selectedExerciseIds]
  );

  // Conta exercícios por grupo muscular para montar os chips de filtro
  const availableGroups = useMemo(() => {
    const counts = {};
    exercises.forEach(ex => {
      const g = ex.muscle_group || 'Outros';
      counts[g] = (counts[g] || 0) + 1;
    });

    const ordered = MUSCLE_ORDER.filter(g => counts[g] > 0);
    const extras = Object.keys(counts)
      .filter(g => !MUSCLE_ORDER.includes(g))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));

    return [...ordered, ...extras].map(g => ({ name: g, count: counts[g] }));
  }, [exercises]);

  // Filtra e agrupa exercícios
  const groupedExercises = useMemo(() => {
    const q = normalizeText(search);

    const filtered = exercises.filter(ex => {
      const matchesMuscle =
        selectedMuscle === 'Todos' || (ex.muscle_group || 'Outros') === selectedMuscle;
      if (!matchesMuscle) return false;
      if (!q) return true;
      return (
        normalizeText(ex.name).includes(q) ||
        normalizeText(ex.muscle_group).includes(q)
      );
    });

    const map = new Map();
    filtered.forEach(ex => {
      const groupName = ex.muscle_group || 'Outros';
      if (!map.has(groupName)) map.set(groupName, []);
      map.get(groupName).push(ex);
    });

    // Ordena os grupos na ordem padrão e os exercícios em ordem alfabética
    const groupKeys = Array.from(map.keys()).sort((a, b) => {
      const idxA = MUSCLE_ORDER.indexOf(a);
      const idxB = MUSCLE_ORDER.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b, 'pt-BR');
    });

    return groupKeys.map(groupName => ({
      groupName,
      items: map
        .get(groupName)
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    }));
  }, [exercises, search, selectedMuscle]);

  function toggleGroup(groupName) {
    setCollapsedGroups(prev => ({
      ...prev,
      [groupName]: !prev[groupName]
    }));
  }

  function handleOpenCreateWithPrefill(prefillName = '') {
    setNewName(prefillName);
    if (selectedMuscle !== 'Todos' && MUSCLE_ORDER.includes(selectedMuscle)) {
      setNewMuscle(selectedMuscle);
    }
    setShowCreateForm(true);
  }

  async function handleCreateSubmit(e) {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) return;

    // Evita duplicata caso já exista
    const existing = exercises.find(
      ex => normalizeText(ex.name) === normalizeText(cleanName)
    );
    if (existing) {
      onSelect(existing);
      return;
    }

    if (!isOnline()) {
      alert('Você está offline. Conecte-se à internet para cadastrar um exercício novo.');
      return;
    }

    setCreating(true);
    try {
      const { data, error } = await supabase
        .from('exercises')
        .insert([{
          profile_id: profileId,
          name: cleanName,
          muscle_group: newMuscle,
          type: newType
        }])
        .select()
        .single();

      if (error) throw error;

      // Atualiza cache local de exercícios
      if (profileId) {
        const cached = getCachedData(`meu_treino_exercises_${profileId}`, []);
        const nextCache = [...cached, data].sort((a, b) =>
          a.name.localeCompare(b.name, 'pt-BR')
        );
        setCachedData(`meu_treino_exercises_${profileId}`, nextCache);
      }

      if (onExerciseCreated) onExerciseCreated(data);
      onSelect(data);
    } catch (err) {
      console.error('Erro ao cadastrar exercício:', err);
      alert('Não foi possível cadastrar o exercício. Tente novamente.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div
      className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border-t sm:border border-slate-800 w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl h-[88vh] sm:h-[82vh] flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="px-5 pt-5 pb-3 border-b border-slate-800/80 shrink-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
                <Dumbbell className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white leading-tight">{title}</h3>
                <p className="text-[11px] text-slate-400">
                  {exercises.length} exercício{exercises.length === 1 ? '' : 's'} disponíveis
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {profileId && (
                <button
                  type="button"
                  onClick={() => {
                    if (showCreateForm) {
                      setShowCreateForm(false);
                    } else {
                      handleOpenCreateWithPrefill(search.trim());
                    }
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition ${
                    showCreateForm
                      ? 'bg-slate-800 text-slate-300 border border-slate-700'
                      : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25'
                  }`}
                >
                  {showCreateForm ? (
                    <>
                      <X className="w-3.5 h-3.5" /> Cancelar
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" /> Novo
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-white rounded-xl bg-slate-800/70 hover:bg-slate-800 transition"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Formulário recolhível de cadastro rápido */}
          {showCreateForm && (
            <form
              onSubmit={handleCreateSubmit}
              className="mb-3 bg-slate-950 p-3.5 rounded-2xl border border-emerald-500/30 space-y-2.5 animate-in fade-in"
            >
              <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider block">
                Cadastrar Novo Exercício
              </span>
              <input
                type="text"
                placeholder="Nome (ex: Rosca Scott Máquina)"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                autoFocus
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newMuscle}
                  onChange={e => setNewMuscle(e.target.value)}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  {MUSCLE_ORDER.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>

                <select
                  value={newType}
                  onChange={e => setNewType(e.target.value)}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="machine">⚙️ Máquina / Polia</option>
                  <option value="free_weight">🏋️ Peso Livre</option>
                  <option value="bodyweight">🤸 Peso Corporal</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={!newName.trim() || creating}
                className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold rounded-xl text-xs transition"
              >
                {creating ? 'Salvando...' : 'Criar e Adicionar'}
              </button>
            </form>
          )}

          {/* Barra de Busca */}
          <div className="relative mb-2.5">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Buscar exercício pelo nome..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-2xl pl-10 pr-9 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white p-0.5"
                aria-label="Limpar busca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Chips de Filtro por Grupo Muscular */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            <button
              type="button"
              onClick={() => setSelectedMuscle('Todos')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0 transition ${
                selectedMuscle === 'Todos'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/20'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              Todos ({exercises.length})
            </button>
            {availableGroups.map(g => (
              <button
                key={g.name}
                type="button"
                onClick={() => setSelectedMuscle(g.name)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0 transition ${
                  selectedMuscle === g.name
                    ? 'bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/20'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {g.name} ({g.count})
              </button>
            ))}
          </div>
        </div>

        {/* Lista Agrupada por Músculo */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {groupedExercises.length === 0 ? (
            <div className="text-center py-10 px-4">
              <Dumbbell className="w-10 h-10 text-slate-700 mx-auto mb-2.5" />
              <p className="text-xs text-slate-400 mb-3">
                {search.trim()
                  ? `Nenhum exercício encontrado para "${search.trim()}".`
                  : 'Nenhum exercício cadastrado ainda.'}
              </p>
              {profileId && (
                <button
                  type="button"
                  onClick={() => handleOpenCreateWithPrefill(search.trim())}
                  className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl text-xs inline-flex items-center gap-1.5 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {search.trim() ? `Cadastrar "${search.trim()}"` : 'Cadastrar Novo Exercício'}
                </button>
              )}
            </div>
          ) : (
            groupedExercises.map(({ groupName, items }) => {
              const isCollapsed = selectedMuscle === 'Todos' && !search.trim() && collapsedGroups[groupName];
              const groupColor = MUSCLE_COLORS[groupName] || 'bg-slate-800 text-slate-300 border-slate-700';

              return (
                <div key={groupName} className="space-y-1.5">
                  {/* Cabeçalho do Grupo Muscular */}
                  <button
                    type="button"
                    onClick={() => toggleGroup(groupName)}
                    className="w-full flex items-center justify-between px-2 py-1.5 rounded-xl hover:bg-slate-800/40 transition sticky top-0 bg-slate-900/95 backdrop-blur-sm z-10"
                  >
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${groupColor}`}>
                        {groupName}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {items.length} {items.length === 1 ? 'exercício' : 'exercícios'}
                      </span>
                    </div>
                    {selectedMuscle === 'Todos' && !search.trim() && (
                      isCollapsed ? (
                        <ChevronRight className="w-4 h-4 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500" />
                      )
                    )}
                  </button>

                  {/* Exercícios do Grupo */}
                  {!isCollapsed && (
                    <div className="space-y-1.5">
                      {items.map(ex => {
                        const badge = getTypeBadge(ex.type);
                        const isAlreadyAdded = selectedIdsSet.has(ex.id);

                        return (
                          <button
                            key={ex.id}
                            type="button"
                            onClick={() => onSelect(ex)}
                            className={`w-full text-left p-3 rounded-2xl border flex items-center justify-between gap-3 transition active:scale-[0.99] ${
                              isAlreadyAdded
                                ? 'bg-emerald-500/5 border-emerald-500/25 hover:bg-emerald-500/10'
                                : 'bg-slate-950/90 border-slate-800/80 hover:border-emerald-500/40 hover:bg-slate-800/60'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-xs text-slate-100 truncate">
                                  {ex.name}
                                </span>
                                {isAlreadyAdded && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 inline-flex items-center gap-0.5 shrink-0">
                                    <Check className="w-2.5 h-2.5" /> Já adicionado
                                  </span>
                                )}
                              </div>
                              <div className="mt-1">
                                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border inline-block ${badge.cls}`}>
                                  {badge.label}
                                </span>
                              </div>
                            </div>

                            <div className="w-7 h-7 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-emerald-400 shrink-0">
                              <Plus className="w-4 h-4" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
