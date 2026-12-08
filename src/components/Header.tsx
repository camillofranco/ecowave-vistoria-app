import { Capacitor } from '@capacitor/core';
import React, { useState, useEffect, useCallback } from 'react';
import logo from '../assets/logo.png';
import { Info, RefreshCw, X, Sun, Moon, Laptop } from 'lucide-react';

const CURRENT_LOCAL_VERSION = '2.10.0';
const NATIVE_OFFLINE = Capacitor.isNativePlatform();

type ThemeMode = 'system' | 'light' | 'dark';

interface RemoteVersionData {
  version: string;
  releaseDate: string;
  title: string;
  changelog: string[];
}

const Header: React.FC<{ hasUnsavedChanges?: boolean }> = ({ hasUnsavedChanges = false }) => {
  const [showModal, setShowModal] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [remoteData, setRemoteData] = useState<RemoteVersionData | null>(null);
  const [hasNewUpdate, setHasNewUpdate] = useState(false);

  // Gerenciamento de Tema (Sistema, Claro, Escuro)
  const [theme, setTheme] = useState<ThemeMode>(() => {
    return (localStorage.getItem('ecowave_theme') as ThemeMode) || 'system';
  });

  useEffect(() => {
    const applyTheme = () => {
      localStorage.setItem('ecowave_theme', theme);
      if (theme === 'light') {
        document.body.className = 'theme-light';
      } else if (theme === 'dark') {
        document.body.className = 'theme-dark';
      } else {
        const isSystemDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        document.body.className = isSystemDark ? 'theme-dark' : 'theme-light';
      }
    };

    applyTheme();

    if (theme === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = (e: MediaQueryListEvent) => {
        document.body.className = e.matches ? 'theme-dark' : 'theme-light';
      };
      mediaQuery.addEventListener('change', listener);
      return () => mediaQuery.removeEventListener('change', listener);
    }
  }, [theme]);

  const cycleTheme = () => {
    setTheme(current => {
      if (current === 'system') return 'light';
      if (current === 'light') return 'dark';
      return 'system';
    });
  };

  const checkUpdates = useCallback(async (manual = false) => {
    if (NATIVE_OFFLINE) return;
    setChecking(true);
    try {
      const response = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (response.ok) {
        const data: RemoteVersionData = await response.json();
        setRemoteData(data);

        // Compara a versão remota com a instalada
        const isNewer = data.version !== CURRENT_LOCAL_VERSION;
        setHasNewUpdate(isNewer);

        // Abre automaticamente se for uma nova versão não instalada
        if (isNewer && !manual) {
          setShowModal(true);
        }
      }
    } catch (e) {
      console.log('Verificação offline');
    } finally {
      setChecking(false);
    }
  }, []);

  // Checagem automática ao abrir o app
  useEffect(() => {
    checkUpdates(false);
  }, [checkUpdates]);

  const handleOpenModal = () => {
    if (!NATIVE_OFFLINE) void checkUpdates(true);
    setShowModal(true);
  };

  const handleApplyUpdate = async () => {
    if (NATIVE_OFFLINE) return;
    if (hasUnsavedChanges) {
      alert('Salve a vistoria antes de atualizar. A atualização recarrega o aplicativo e as alterações abertas ainda não foram salvas.');
      return;
    }
    setUpdating(true);
    try {
      if (remoteData?.version) {
        localStorage.setItem('ecowave_installed_version', remoteData.version);
      } else {
        localStorage.setItem('ecowave_installed_version', CURRENT_LOCAL_VERSION);
      }

      if ('caches' in window) {
        const names = await caches.keys();
        await Promise.all(names.map(name => caches.delete(name)));
      }

      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (let reg of registrations) {
          await reg.unregister();
        }
      }
    } catch (e) {
      console.log('Erro ao limpar cache', e);
    }

    setTimeout(() => {
      window.location.reload();
    }, 400);
  };

  const changelogItems = remoteData?.changelog || [
    'Ficha fotográfica por ponto e procedimento',
    'Leitura da fase em m³ e resultado do teste em litros',
    'Temperaturas do aquecedor e do teste de gás em °C',
    'Nova organização do laudo e das fotos da vistoria'
  ];

  return (
    <>
      <header className="brand-header">
        <div className="brand-title">
          <img src={logo} alt="Ecowave" />
          <span>Vistorias</span>
        </div>
        <div className="brand-controls">
          <button
            type="button"
            className="brand-control"
            onClick={cycleTheme}
            aria-label={`Alterar tema. Tema atual: ${theme === 'system' ? 'automático' : theme === 'light' ? 'claro' : 'escuro'}`}
            title="Alterar tema"
          >
            {theme === 'system' ? <Laptop size={19} /> : theme === 'light' ? <Sun size={19} /> : <Moon size={19} />}
          </button>
          <button
            type="button"
            className={`brand-control brand-version${hasNewUpdate ? ' update-available' : ''}`}
            onClick={handleOpenModal}
            aria-label={hasNewUpdate ? 'Abrir nova atualização' : `Informações da versão ${CURRENT_LOCAL_VERSION}`}
          >
            <Info size={17} />
            <span>{hasNewUpdate ? 'Atualizar' : `v${CURRENT_LOCAL_VERSION}`}</span>
          </button>
        </div>
      </header>

      {showModal && (
        <dialog
          className="version-dialog"
          aria-labelledby="version-title"
          ref={dialog => { if (dialog && !dialog.open) dialog.showModal(); }}
          onCancel={e => { if (updating) e.preventDefault(); }}
          onClose={() => setShowModal(false)}
        >
          <div className="version-heading">
            <h2 id="version-title">{hasNewUpdate ? 'Atualização disponível' : 'Versão instalada'}</h2>
            <form method="dialog">
              <button className="secondary" type="submit" disabled={updating} aria-label="Fechar atualizações"><X size={19} /></button>
            </form>
          </div>
          <p className="version-number">Ecowave Vistorias {hasNewUpdate ? remoteData?.version : CURRENT_LOCAL_VERSION}</p>
          <ul className="version-changes">
            {changelogItems.map(item => <li key={item}>{item}</li>)}
          </ul>
          {NATIVE_OFFLINE && <p className="version-help">A interface fica neste aparelho. As atualizações são instaladas por APK.</p>}
          <div className="version-actions">
            {hasNewUpdate && (
              <button type="button" onClick={handleApplyUpdate} disabled={updating}>
                <RefreshCw size={18} className={updating ? 'spin' : ''} />
                {updating ? 'Instalando atualização…' : 'Instalar atualização'}
              </button>
            )}
            <form method="dialog">
              <button type="submit" className={hasNewUpdate ? 'secondary' : ''} disabled={updating}>
                {hasNewUpdate ? 'Agora não' : 'Concluir'}
              </button>
            </form>
            {!NATIVE_OFFLINE && !hasNewUpdate && (
              <button type="button" className="secondary" onClick={() => void checkUpdates(true)} disabled={checking}>
                <RefreshCw size={16} className={checking ? 'spin' : ''} />
                {checking ? 'Verificando…' : 'Verificar atualizações'}
              </button>
            )}
          </div>
        </dialog>
      )}
    </>
  );
};

export default Header;
