import React, { useRef, useState } from 'react';
import { WorkoutTemplate, Exercise, MuscleId, Workout } from '../../types';
import { getMuscleBroName } from '../../lib/muscleMath';
import { EXERCISES_MAP } from '../../lib/exerciseDatabase';
import { ExerciseSelectorModal } from '../workout/ExerciseSelectorModal';
import { Pencil, Play, Plus, Search, Trash2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useDiscardQuestion } from '../ui/useDiscardQuestion';
import { REST_CHOICES, repRange, restText } from '../ui/format';
import { btn, card, chip, field, iconBtn, label, muted, pageTitle, sectionTitle, selectField } from '../ui/styles';

const restFromText = (text: string) => Math.max(30, parseInt(text) || 90);

/** The rest of one exercise: a length from the list, or "Other" with the seconds typed in */
const RestField: React.FC<{ id: string; value: number; onChange: (seconds: number) => void }> = ({ id, value, onChange }) => {
  // What is in the seconds field, or null while a length from the list is chosen
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <div className="max-sm:col-span-2 max-sm:flex gap-3">
      <div className="min-w-0 flex-1">
        <label htmlFor={id}>Rest</label>
        <select
          id={id}
          value={typed === null ? value : 'other'}
          onChange={e => {
            if (e.target.value === 'other') {
              setTyped(`${value}`);
              return;
            }
            setTyped(null);
            onChange(Number(e.target.value));
          }}
          className={`${selectField} mt-1 font-semibold tabular-nums`}
        >
          {/* A stored rest can be one that isn't in the list */}
          {[...new Set([...REST_CHOICES, value])].sort((a, b) => a - b).map(seconds => (
            <option key={seconds} value={seconds}>{restText(seconds)}</option>
          ))}
          <option value="other">Other</option>
        </select>
      </div>
      {typed !== null && (
        <div className="w-24 shrink-0 sm:w-full sm:mt-2">
          <label htmlFor={`${id}-seconds`}>Seconds</label>
          <input
            id={`${id}-seconds`}
            type="number"
            inputMode="numeric"
            min="30"
            aria-label="Rest in seconds"
            autoFocus
            value={typed}
            onFocus={e => e.target.select()}
            onChange={e => {
              setTyped(e.target.value);
              onChange(restFromText(e.target.value));
            }}
            // The field itself is only corrected once it is left: "4" can be the start of 45
            onBlur={() => setTyped(`${restFromText(typed)}`)}
            className={`${field} mt-1 px-1 text-center font-semibold tabular-nums`}
          />
        </div>
      )}
    </div>
  );
};

interface TemplatesViewProps {
  templates: WorkoutTemplate[];
  previousWorkouts?: Workout[];
  onStartTemplate: (template: WorkoutTemplate) => void;
  onSaveTemplate: (template: WorkoutTemplate) => void;
  onDeleteTemplate: (id: string) => void;
}

export const TemplatesView: React.FC<TemplatesViewProps> = ({
  templates,
  previousWorkouts = [],
  onStartTemplate,
  onSaveTemplate,
  onDeleteTemplate
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Modal State for creating or editing template
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [templateName, setTemplateName] = useState('');
  const [templateDescription, setTemplateDescription] = useState('');
  const [templateCategory, setTemplateCategory] = useState<string>('custom');
  const nextKey = useRef(0);
  const [templateExercises, setTemplateExercises] = useState<Array<{
    /** Only for this window: keeps each row's own state when another one is removed */
    key: number;
    exerciseId: string;
    exerciseName: string;
    targetSets: number;
    repMin: number;
    repMax: number;
    restSeconds: number;
  }>>([]);
  // What the window opened with, to tell whether something really changed
  const [openedWith, setOpenedWith] = useState('');
  const formText = (name: string, description: string, category: string, exercises: typeof templateExercises) =>
    JSON.stringify([name.trim(), description.trim(), category, exercises.map(({ key, ...exercise }) => exercise)]);
  const { tryToClose, question } = useDiscardQuestion(
    isModalOpen && formText(templateName, templateDescription, templateCategory, templateExercises) !== openedWith,
    () => setIsModalOpen(false)
  );
  const [showExerciseSelector, setShowExerciseSelector] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Helper to safely extract muscles trained from a template
  const getTemplateMuscles = (tpl: WorkoutTemplate): MuscleId[] => {
    if (tpl.targetMuscles && tpl.targetMuscles.length > 0) {
      return tpl.targetMuscles;
    }
    const derived = new Set<MuscleId>();
    for (const ex of tpl.exercises || []) {
      const def = EXERCISES_MAP[ex.exerciseId];
      if (def?.muscles) {
        for (const m of def.muscles) {
          derived.add(m.muscleId);
        }
      }
    }
    return Array.from(derived).slice(0, 4);
  };

  const categories = [
    { id: 'all', label: 'All' },
    { id: 'push', label: 'Push' },
    { id: 'pull', label: 'Pull' },
    { id: 'legs', label: 'Legs' },
    { id: 'upper', label: 'Upper' },
    { id: 'lower', label: 'Lower' },
    { id: 'full_body', label: 'Full body' },
    { id: 'custom', label: 'Custom' }
  ];

  const filteredTemplates = (templates || []).filter(tpl => {
    const matchesSearch =
      tpl.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      tpl.exercises?.some(e => e.exerciseName?.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesCategory =
      selectedCategory === 'all' ||
      tpl.category?.toLowerCase() === selectedCategory.toLowerCase();
    return matchesSearch && matchesCategory;
  });

  const handleOpenCreateModal = () => {
    setEditingTemplateId(null);
    setTemplateName('');
    setTemplateDescription('');
    setTemplateCategory('custom');
    setTemplateExercises([]);
    setOpenedWith(formText('', '', 'custom', []));
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (tpl: WorkoutTemplate) => {
    setEditingTemplateId(tpl.id);
    setTemplateName(tpl.name || '');
    setTemplateDescription(tpl.description || '');
    setTemplateCategory(tpl.category || 'custom');
    const exercises = (tpl.exercises || []).map(e => ({
      key: nextKey.current++,
      exerciseId: e.exerciseId,
      exerciseName: e.exerciseName,
      targetSets: e.targetSets || e.sets || 3,
      repMin: e.repMin || 8,
      repMax: e.repMax || 12,
      restSeconds: e.restSeconds || 90
    }));
    setTemplateExercises(exercises);
    setOpenedWith(formText(tpl.name || '', tpl.description || '', tpl.category || 'custom', exercises));
    setIsModalOpen(true);
  };

  const handleAddExercise = (ex: Exercise) => {
    setTemplateExercises(prev => [
      ...prev,
      {
        key: nextKey.current++,
        exerciseId: ex.id,
        exerciseName: ex.name,
        targetSets: 3,
        repMin: 8,
        repMax: 12,
        restSeconds: 90
      }
    ]);
  };

  const handleUpdateExerciseParam = (
    index: number,
    field: 'targetSets' | 'repMin' | 'repMax' | 'restSeconds',
    val: number
  ) => {
    setTemplateExercises(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: val };
      return updated;
    });
  };

  const handleRemoveExercise = (index: number) => {
    setTemplateExercises(prev => prev.filter((_, i) => i !== index));
  };

  const handleSaveTemplate = () => {
    if (!templateName.trim() || templateExercises.length === 0) return;

    const estimatedMins = Math.max(30, Math.round(templateExercises.length * 8.5));
    const targetMuscles: MuscleId[] = Array.from(
      new Set(
        templateExercises.flatMap(e => {
          const def = EXERCISES_MAP[e.exerciseId];
          return def ? def.muscles.map(m => m.muscleId) : [];
        })
      )
    );

    const updatedTemplate: WorkoutTemplate = {
      id: editingTemplateId || `template_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      name: templateName.trim(),
      description: templateDescription.trim(),
      category: templateCategory,
      estimatedMinutes: estimatedMins,
      estimatedDurationMinutes: estimatedMins,
      targetMuscles,
      exercises: templateExercises.map(e => ({
        exerciseId: e.exerciseId,
        exerciseName: e.exerciseName,
        sets: e.targetSets,
        targetSets: e.targetSets,
        repMin: Math.min(e.repMin, e.repMax),
        repMax: Math.max(e.repMin, e.repMax),
        restSeconds: e.restSeconds
      }))
    };

    onSaveTemplate(updatedTemplate);
    setIsModalOpen(false);
  };

  const numberField = `${field} px-1 text-center font-semibold tabular-nums`;

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h1 className={pageTitle}>Routines</h1>
        <button id="create-routine-btn" onClick={handleOpenCreateModal} className={btn.secondary}>
          <Plus className="w-4 h-4" /> New routine
        </button>
      </div>

      <div className="mt-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${muted}`} />
          <input
            type="search"
            placeholder="Search routines or exercises"
            aria-label="Search routines or exercises"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className={`${field} pl-10`}
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 scrollbar-none" role="group" aria-label="Type of routine">
          {categories.map(cat => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              aria-pressed={selectedCategory === cat.id}
              className={chip(selectedCategory === cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredTemplates.map(tpl => {
          const muscles = getTemplateMuscles(tpl);
          const duration =
            tpl.estimatedDurationMinutes ||
            tpl.estimatedMinutes ||
            Math.round((tpl.exercises?.length || 4) * 8.5);
          const category = (tpl.category || '').replace(/_/g, ' ');

          return (
            <article key={tpl.id} className={`${card} p-4 flex flex-col`}>
              <h2 className="text-base font-semibold wrap-anywhere">{tpl.name}</h2>
              <p className={`text-sm first-letter:uppercase ${muted}`}>
                {category && `${category}, `}about {duration} min
              </p>
              {tpl.description && <p className={`mt-1.5 text-sm line-clamp-2 ${muted}`}>{tpl.description}</p>}

              <ul className="mt-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
                {(tpl.exercises || []).slice(0, 4).map((e, idx) => (
                  <li key={idx} className="flex justify-between gap-3 py-1">
                    <span className="min-w-0 truncate" title={e.exerciseName}>{e.exerciseName}</span>
                    <span className={`shrink-0 tabular-nums ${muted}`}>
                      {e.targetSets || e.sets || 3} × {repRange(e.repMin || 8, e.repMax || 12)} reps
                    </span>
                  </li>
                ))}
                {(tpl.exercises?.length || 0) > 4 && (
                  <li className={`py-1 ${muted}`}>and {(tpl.exercises?.length || 0) - 4} more</li>
                )}
              </ul>

              {muscles.length > 0 && (
                <p className={`mt-2 text-xs ${muted}`}>
                  Trains {muscles.map(mId => getMuscleBroName(mId).toLowerCase()).join(', ')}
                </p>
              )}

              <div className="mt-auto pt-4 flex items-center gap-1">
                {confirmDeleteId === tpl.id ? (
                  <>
                    <p className="mr-auto text-sm font-medium">Delete routine?</p>
                    <button onClick={() => setConfirmDeleteId(null)} className={`${btn.quiet} min-h-11`}>
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        setConfirmDeleteId(null);
                        onDeleteTemplate(tpl.id);
                      }}
                      className={btn.danger}
                    >
                      Delete
                    </button>
                  </>
                ) : (
                  <>
                    <button onClick={() => onStartTemplate(tpl)} className={`${btn.secondary} flex-1 mr-1`}>
                      <Play className="w-4 h-4 fill-current text-blue-600 dark:text-blue-400" /> Start
                    </button>
                    <button onClick={() => handleOpenEditModal(tpl)} className={iconBtn} title="Edit routine" aria-label={`Edit ${tpl.name}`}>
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => setConfirmDeleteId(tpl.id)} className={iconBtn} title="Delete routine" aria-label={`Delete ${tpl.name}`}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </article>
          );
        })}

        {filteredTemplates.length === 0 && (
          <div className="col-span-full py-16 text-center">
            <h2 className={sectionTitle}>{(templates || []).length === 0 ? 'No routines yet' : 'No routines match'}</h2>
            <p className={`mt-1 text-sm ${muted}`}>A routine is a list of exercises you can start in one tap.</p>
            <button onClick={handleOpenCreateModal} className={`${btn.primary} mt-4`}>
              <Plus className="w-4 h-4" /> New routine
            </button>
          </div>
        )}
      </div>

      {isModalOpen && (
        <Modal
          title={editingTemplateId ? 'Edit routine' : 'New routine'}
          size="lg"
          onClose={tryToClose}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" onClick={tryToClose} className={`${btn.quiet} min-h-11`}>
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveTemplate}
                disabled={!templateName.trim() || templateExercises.length === 0}
                className={btn.primary}
              >
                {editingTemplateId ? 'Save' : 'Create routine'}
              </button>
            </div>
          }
        >
          <label htmlFor="routine-name" className={label}>Name</label>
          <input
            id="routine-name"
            type="text"
            placeholder="For example, chest and back"
            value={templateName}
            onChange={e => setTemplateName(e.target.value)}
            className={field}
          />

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="routine-type" className={label}>Type</label>
              <select
                id="routine-type"
                value={templateCategory}
                onChange={e => setTemplateCategory(e.target.value)}
                className={selectField}
              >
                {!['push', 'pull', 'legs', 'upper', 'lower', 'full_body', 'custom'].includes(templateCategory) && (
                  <option value={templateCategory}>
                    {templateCategory.charAt(0).toUpperCase() + templateCategory.slice(1).replace(/_/g, ' ')}
                  </option>
                )}
                <option value="push">Push: chest, shoulders, triceps</option>
                <option value="pull">Pull: back, biceps, rear delts</option>
                <option value="legs">Legs</option>
                <option value="upper">Upper body</option>
                <option value="lower">Lower body</option>
                <option value="full_body">Full body</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div>
              <label htmlFor="routine-description" className={label}>Description (optional)</label>
              <input
                id="routine-description"
                type="text"
                value={templateDescription}
                onChange={e => setTemplateDescription(e.target.value)}
                className={field}
              />
            </div>
          </div>

          <h3 className={`${sectionTitle} mt-6`}>Exercises</h3>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {templateExercises.map((e, idx) => (
              <section key={e.key} className="py-3" aria-label={e.exerciseName}>
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold wrap-anywhere">{e.exerciseName}</h4>
                  <button
                    type="button"
                    onClick={() => handleRemoveExercise(idx)}
                    className={iconBtn}
                    title="Remove exercise"
                    aria-label={`Remove ${e.exerciseName}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className={`grid grid-cols-[1fr_2fr] sm:grid-cols-[1fr_2fr_1.5fr] gap-3 text-xs ${muted}`}>
                  <label>
                    Sets
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max="10"
                      value={e.targetSets}
                      onFocus={ev => ev.target.select()}
                      onChange={ev => handleUpdateExerciseParam(idx, 'targetSets', Math.max(1, parseInt(ev.target.value) || 1))}
                      className={`${numberField} mt-1`}
                    />
                  </label>
                  <div>
                    Reps
                    <div className="mt-1 flex items-center gap-1.5">
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max="50"
                        aria-label="Fewest reps"
                        value={e.repMin}
                        onFocus={ev => ev.target.select()}
                        onChange={ev => handleUpdateExerciseParam(idx, 'repMin', Math.max(1, parseInt(ev.target.value) || 1))}
                        onBlur={() => e.repMin > e.repMax && handleUpdateExerciseParam(idx, 'repMax', e.repMin)}
                        className={numberField}
                      />
                      <span>to</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max="50"
                        aria-label="Most reps"
                        value={e.repMax}
                        onFocus={ev => ev.target.select()}
                        onChange={ev => handleUpdateExerciseParam(idx, 'repMax', Math.max(1, parseInt(ev.target.value) || 1))}
                        onBlur={() => e.repMax < e.repMin && handleUpdateExerciseParam(idx, 'repMin', e.repMax)}
                        className={numberField}
                      />
                    </div>
                  </div>
                  <RestField
                    id={`routine-rest-${idx}`}
                    value={e.restSeconds}
                    onChange={seconds => handleUpdateExerciseParam(idx, 'restSeconds', seconds)}
                  />
                </div>
              </section>
            ))}
          </div>
          {templateExercises.length === 0 && (
            <p className={`mt-1 text-sm ${muted}`}>Add at least one to create the routine.</p>
          )}
          <button type="button" onClick={() => setShowExerciseSelector(true)} className={`${btn.secondary} mt-3 w-full`}>
            <Plus className="w-4 h-4" /> Add exercise
          </button>
          {question}
        </Modal>
      )}

      {showExerciseSelector && (
        <ExerciseSelectorModal
          title="Add exercise"
          onSelect={handleAddExercise}
          onClose={() => setShowExerciseSelector(false)}
          previousWorkouts={previousWorkouts}
        />
      )}
    </div>
  );
};
