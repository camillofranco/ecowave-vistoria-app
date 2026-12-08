import { useEffect, useRef, useState } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { ArrowLeft, Camera as CameraIcon, ChevronRight, ImagePlus, Plus, Save, Trash2, X } from 'lucide-react';
import { changePoint, equipmentLocations, evidenceLiters, formatQuantity, isEquipment, isMeter, matchingBefore, pointsFor, procedureLabel, serviceName, validateEvidence } from '../utils/evidence';
import type { EvidenceService, EvidenceStage, PhotoEvidence } from '../utils/evidence';
import './PhotoEvidenceForm.css';

const testNumbers = [1, 2, 3] as const;
const heaterStages = ['heaterAbove', 'heaterBelow', 'heaterIdeal'] as const;

export function EvidenceList({ entries, onNew, onEdit }: {
  entries: PhotoEvidence[]; onNew: () => void; onEdit: (entry: PhotoEvidence) => void;
}) {
  return <section className="card evidence-index" aria-label="Fotos da vistoria">
    <div className="evidence-index-head"><div><p className="evidence-kicker">Evidências</p><h2>Registro fotográfico</h2></div>
      <button type="button" className="evidence-add" onClick={onNew}><Plus size={18} aria-hidden="true"/>Adicionar foto</button></div>
    {entries.length > 0 && <details><summary>{entries.length === 1 ? '1 foto salva' : entries.length + ' fotos salvas'}</summary>
      <ol>{entries.map((e, i) => <li key={e.id}><button type="button" className="evidence-list-item" onClick={() => onEdit(e)}>
        <img src={e.image} alt="" loading="lazy"/><span><strong>{e.point}</strong><small>Foto {i + 1} · {procedureLabel(e)}</small></span>
        <ChevronRight size={18} aria-hidden="true"/></button></li>)}</ol>
    </details>}
  </section>;
}

async function readAttachment(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error();
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', .84);
  } finally { URL.revokeObjectURL(url); }
}

type Props = {
  entry: PhotoEvidence; entries: PhotoEvidence[]; services: EvidenceService[];
  onChange: (entry: PhotoEvidence) => void; onSave: (entry: PhotoEvidence) => Promise<void>;
  onCancel: () => void; onRemove: (id: string) => Promise<void>;
};

export function PhotoEvidenceForm({ entry, entries, services, onChange, onSave, onCancel, onRemove }: Props) {
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [zoom, setZoom] = useState(false);
  const gallery = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const active = useRef(true);
  const closeZoom = useRef<HTMLButtonElement>(null);
  const imageButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => { if (zoom) closeZoom.current?.focus(); }, [zoom]);

  const index = entries.findIndex(item => item.id === entry.id);
  const position = index < 0 ? entries.length + 1 : index + 1;
  const total = index < 0 ? entries.length + 1 : entries.length;
  const equipment = isEquipment(entry.point);
  const meter = isMeter(entry.point);
  const liters = evidenceLiters(entry, entries);
  const update = (patch: Partial<PhotoEvidence>) => { setError(''); onChange({ ...entry, ...patch }); };
  const switchPoint = (service: EvidenceService, point: string) => { setError(''); onChange(changePoint(entry, service, point)); };
  const selectStage = (value: string) => {
    const [stage, indexText] = value.split('-');
    update({ stage: stage as EvidenceStage, test: indexText ? Number(indexText) as 1 | 2 | 3 : undefined,
      ...(meter ? {reading: ''} : {}) });
  };
  const run = async (job: () => Promise<void>, message: string) => {
    if (lock.current) return;
    lock.current = true; setWorking(true); setError('');
    try { await job(); } catch { if (active.current) setError(message); }
    finally { lock.current = false; if (active.current) setWorking(false); }
  };
  const selectImage = (file?: File) => {
    if (!file) return;
    void run(async () => {
      const image = await readAttachment(file);
      if (active.current) update({image, timestamp: new Date().toISOString(), timeOrigin:'attachment'});
    }, 'Não foi possível abrir a imagem. Escolha outra foto.');
  };
  const takePhoto = () => {
    void run(async () => {
      try {
        const image = await Camera.getPhoto({quality:82,width:1800,correctOrientation:true,allowEditing:false,resultType:CameraResultType.DataUrl,source:CameraSource.Camera,saveToGallery:false});
        if (active.current && image.dataUrl) update({image:image.dataUrl, timestamp:new Date().toISOString(), timeOrigin:'capture'});
      } catch (reason) {
        if (!/cancel/i.test(String(reason))) throw reason;
      }
    }, 'A câmera está indisponível. Confira a permissão no Android ou escolha uma imagem da galeria.');
  };
  const save = () => {
    const issue = validateEvidence(entry, entries);
    if (issue) { setError(issue); return; }
    void run(() => onSave(entry), 'A foto continua na ficha. Confira o espaço disponível e tente salvar novamente.');
  };
  const dismissZoom = () => { setZoom(false); imageButton.current?.focus(); };
  const leave = () => {
    const unchanged = index >= 0 && JSON.stringify(entries[index]) === JSON.stringify(entry);
    if (!working && (unchanged || window.confirm('Descartar as alterações desta ficha de foto?'))) onCancel();
  };
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { if (zoom) dismissZoom(); else leave(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const stageValue = entry.test ? entry.stage + '-' + entry.test : entry.stage;
  return <main className="evidence-editor" aria-busy={working}>
    <header className="evidence-toolbar"><button type="button" className="evidence-back" aria-label="Voltar à vistoria" onClick={leave} disabled={working}><ArrowLeft size={22}/></button>
      <h1>Registro fotográfico</h1><span>Foto {position} de {total}</span></header>
    <fieldset disabled={working}>
      <div className="evidence-heading">
        {services.length > 1 || !services.includes(entry.service) ? <label className="evidence-service">Serviço<select value={entry.service} onChange={ev => { const s = ev.target.value as EvidenceService; switchPoint(s, pointsFor(s)[0]); }}>
          {!services.includes(entry.service) && <option value={entry.service} disabled>{serviceName[entry.service]} · serviço removido</option>}{services.map(s => <option key={s} value={s}>{serviceName[s]}</option>)}</select></label>
          : <p className="evidence-kicker">{serviceName[entry.service]}</p>}
        <label className="evidence-point">Ponto de consumo<select value={entry.point} onChange={ev => switchPoint(entry.service, ev.target.value)}>
          {pointsFor(entry.service).map(p => <option key={p}>{p}</option>)}
        </select></label>
      </div>
      {entry.image && <button ref={imageButton} className="evidence-image" type="button" onClick={() => setZoom(true)} aria-label={'Ampliar foto de ' + entry.point}>
        <img src={entry.image} alt={entry.point}/></button>}
      <div className="evidence-media-actions">
        {Capacitor.isNativePlatform() && <button type="button" className="secondary" onClick={takePhoto}><CameraIcon size={18}/>{entry.image ? 'Refazer foto' : 'Fotografar'}</button>}
        <button type="button" className="secondary" onClick={() => gallery.current?.click()}><ImagePlus size={18}/>{entry.image ? 'Trocar imagem' : 'Escolher da galeria'}</button>
        <input ref={gallery} className="evidence-file" type="file" accept="image/*" aria-label="Escolher imagem da galeria" onChange={ev => {selectImage(ev.target.files?.[0]); ev.target.value='';}}/>
      </div>
      {equipment && <label>Local<select value={entry.location ?? ''} onChange={ev => update({location:ev.target.value})}>
        <option value="">Selecionar local</option>{equipmentLocations.map(loc => <option key={loc}>{loc}</option>)}</select></label>}
      {equipment ? <label>Procedimento<select value={stageValue} onChange={ev => selectStage(ev.target.value)}>
        {meter ? <><option value="initial">Leitura inicial</option>{testNumbers.flatMap(test => (['before','after'] as const).map(stage =>
          <option key={stage + test} value={stage + '-' + test}>{procedureLabel({...entry,stage,test})}</option>))}</>
          : heaterStages.map(stage => <option key={stage} value={stage}>{procedureLabel({...entry,stage})}</option>)}
      </select></label> : <div className="evidence-fixed"><span>Procedimento</span><strong>Teste de consumo</strong></div>}
      {meter && <label>{entry.stage === 'initial' ? 'Leitura inicial (m³)' : entry.stage === 'before' ? 'Leitura antes do teste (m³)' : 'Leitura após o teste (m³)'}
        <input type="text" inputMode="decimal" autoComplete="off" placeholder="0,000" value={entry.reading ?? ''} onChange={ev => update({reading:ev.target.value})}/></label>}
      {entry.point === 'Aquecedor a gás' && <>
        <label>Temperatura do aquecedor (°C)<input type="text" inputMode="decimal" placeholder="0,0" value={entry.heaterTemperature ?? ''} onChange={ev => update({heaterTemperature:ev.target.value})}/></label>
        <label>Temperatura de teste de gás (°C)<input type="text" inputMode="decimal" placeholder="0,0" value={entry.gasTestTemperature ?? ''} onChange={ev => update({gasTestTemperature:ev.target.value})}/></label>
      </>}
      {!equipment && <label>Observação do ponto (opcional)<input type="text" placeholder="Ex.: Suíte 2" value={entry.observation ?? ''} onChange={ev => update({observation:ev.target.value})}/></label>}
      {liters !== null && <output className="evidence-result"><span>Resultado do teste</span><strong>{formatQuantity(liters)} L</strong></output>}
      {entry.stage === 'after' && !matchingBefore(entry, entries) && <p className="evidence-hint">Inclua a foto anterior do mesmo teste e local para calcular o resultado.</p>}
      {error && <p role="alert" className="evidence-error">{error}</p>}
      <button type="button" className="evidence-save" onClick={save}><Save size={18}/>{working ? 'Aguarde…' : 'Salvar foto'}</button>
      {index >= 0 && <button type="button" className="evidence-delete secondary" onClick={() => {
        if(window.confirm('Remover esta foto da vistoria?')) void run(() => onRemove(entry.id), 'Falha ao remover. Tente novamente.');
      }}><Trash2 size={16}/>Remover foto</button>}
    </fieldset>
    {zoom && <dialog open aria-modal="true" aria-label="Foto ampliada" className="evidence-zoom" onCancel={dismissZoom}>
      <button ref={closeZoom} type="button" className="secondary" autoFocus onClick={dismissZoom}><X size={18}/>Fechar foto</button><img src={entry.image} alt={entry.point}/>
    </dialog>}
  </main>;
}
