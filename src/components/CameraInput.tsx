import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Camera as CameraIcon, RefreshCw, X } from 'lucide-react';

interface CameraInputProps {
  label: string;
  onPhotoTaken: (base64: string) => void;
  initialValue?: string;
}

const CameraInput: React.FC<CameraInputProps> = ({ label, onPhotoTaken, initialValue }) => {
  const preview = initialValue;
  const currentValue = useRef(initialValue);
  useLayoutEffect(() => { currentValue.current = initialValue; }, [initialValue]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);

  const lifecycle = useRef({ mounted: true, request: 0 });
  useEffect(() => { const state = lifecycle.current; state.mounted = true; return () => { state.mounted = false; ++state.request; }; }, []);
  const takePhoto = async () => {
    if (loading) return;
    const request = ++lifecycle.current.request;
    const startingValue = initialValue;
    try {
      setLoading(true);
      const image = await Camera.getPhoto({
        quality: 75,
        width: 1280, // Limita largura máxima (reduz tamanho do arquivo e acelera o app)
        correctOrientation: true,
        allowEditing: false,
        resultType: CameraResultType.DataUrl,
        source: CameraSource.Camera,
        saveToGallery: false,
        promptLabelHeader: 'Ecowave Vistoria',
        promptLabelPhoto: 'Escolher da Galeria',
        promptLabelPicture: 'Tirar Foto'
      });

      if (lifecycle.current.mounted && request === lifecycle.current.request && currentValue.current === startingValue && image.dataUrl) {
        onPhotoTaken(image.dataUrl);
      }
    } catch (error) {
      console.error('Erro ao capturar foto:', error);
    } finally {
      if (lifecycle.current.mounted && request === lifecycle.current.request) setLoading(false);
    }
  };

  const clearPhoto = (e: React.MouseEvent) => {
    e.stopPropagation();
    ++lifecycle.current.request;
    setLoading(false);
    onPhotoTaken('');
  };

  return (
    <div className="form-group">
      <span className="photo-label">{label}</span>
      <div className="photo-container">
        {preview ? (
          <>
            <button
              type="button"
              className="photo-target"
              aria-label={`Ampliar foto: ${label}`}
              onClick={() => setShowModal(true)}
            >
              <img src={preview} alt="Preview" className="photo-preview" />
            </button>
            <div className="photo-tools">
              <button type="button" className="secondary" aria-label={`Refazer foto: ${label}`} onClick={takePhoto} disabled={loading}>
                <RefreshCw size={18} />
              </button>
              <button type="button" className="secondary photo-remove" aria-label={`Remover foto: ${label}`} onClick={clearPhoto}>
                <X size={18} />
              </button>
            </div>
          </>
        ) : (
          <button type="button" className="photo-target photo-placeholder" onClick={takePhoto} disabled={loading} aria-label={`Fotografar: ${label}`}>
            <CameraIcon size={28} />
            <span>{loading ? 'Abrindo câmera...' : 'Toque para tirar foto'}</span>
          </button>
        )}
      </div>

      {showModal && preview && (
        <dialog
          className="photo-dialog"
          aria-label={label}
          ref={dialog => { if (dialog && !dialog.open) dialog.showModal(); }}
          onClose={() => setShowModal(false)}
          onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
        >
          <form method="dialog" className="photo-dialog-actions">
            <button type="submit" className="photo-close" autoFocus><X size={18} /> Fechar</button>
          </form>
          <figure>
            <img src={preview} alt={label} />
            <figcaption>{label}</figcaption>
          </figure>
        </dialog>
      )}
    </div>
  );
};

export default CameraInput;
