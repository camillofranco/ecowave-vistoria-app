import type { Vistoria } from '../db/database';

type NoteField = 'constatacao_tecnica' | 'parecer_tecnico';

type InspectionNotesProps = {
  visit: Partial<Pick<Vistoria, NoteField>>;
  onChange: (field: NoteField, value: string) => void;
};

export default function InspectionNotes({ visit, onChange }: InspectionNotesProps) {
  return <>
    <div className="form-group">
      <label htmlFor="inspection-findings">Constatação técnica (opcional)</label>
      <textarea
        id="inspection-findings"
        rows={3}
        placeholder="Descreva o que os testes demonstraram."
        value={visit.constatacao_tecnica || ''}
        onChange={event => onChange('constatacao_tecnica', event.target.value)}
      />
    </div>
    <div className="form-group">
      <label htmlFor="inspection-observations">Observações e parecer técnico (obrigatório)</label>
      <textarea
        id="inspection-observations"
        aria-required="true"
        rows={4}
        placeholder="Registre observações ou orientações para o responsável."
        value={visit.parecer_tecnico || ''}
        onChange={event => onChange('parecer_tecnico', event.target.value)}
      />
    </div>
  </>;
}
