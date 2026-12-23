import { useEffect, useState } from 'react';
import { fetchCatalog } from './lib/api';
import ImportPanel from './components/ImportPanel';
import DemoPage from './components/DemoPage';
import SettingsPage from './components/SettingsPage';
import logo from './components/dna_logo.png';

import { getFileIcon } from './components/ImportPanel';

export default function App() {
  const [page, setPage] = useState('home');
  const [catalog, setCatalog] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chainSettings, setChainSettings] = useState({
    encoder: 'gray',
    decoder: 'gray',
    protection: 'bcjr_ldpc',
    protectionParameters: {},
    channel: 'modele1',
    seed: '',
    channelParameters: {},
  });

  useEffect(() => {
    let cancelled = false;
    fetchCatalog()
      .then((data) => {
        if (!cancelled) setCatalog(data);
      })
      .catch(() => {
        if (!cancelled) setCatalog({});
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Navigation partageable et bouton retour du navigateur (#accueil / #demo)
  useEffect(() => {
    const syncFromHash = () => {
      const hash = window.location.hash;
      setPage(hash === '#demo' ? 'demo' : hash === '#settings' ? 'settings' : 'home');
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  useEffect(() => {
    if (!catalog) return;
    setChainSettings((current) => {
      const encoder = current.encoder
        || catalog.encoder?.find((item) => item.slug === 'gray')?.slug
        || catalog.encoder?.[0]?.slug
        || '';
      const decoder = current.decoder || 'gray';
      const protection = current.protection || 'bcjr_ldpc';
      const channelSlug = current.channel || 'modele1';
      const channel = catalog.channel?.find((item) => item.slug === channelSlug);
      const protectionStrategy = catalog.protection
        ?.find((item) => item.slug === protection);
      const channelDefaults = Object.fromEntries(
        Object.entries(channel?.parameters ?? {})
          .filter(([name]) => name !== 'seed')
          .map(([name, parameter]) => [name, parameter.default ?? 0]),
      );
      const protectionDefaults = Object.fromEntries(
        Object.entries(protectionStrategy?.parameters ?? {})
          .map(([name, parameter]) => [name, parameter.default ?? 0]),
      );
      const channelParameters = { ...channelDefaults, ...current.channelParameters };
      const protectionParameters = {
        ...protectionDefaults,
        ...current.protectionParameters,
      };

      if (Object.keys(current.protectionParameters).length === 0) {
        if (channelSlug === 'modele1') {
          ['pi', 'pd', 'pts'].forEach((name) => {
            if (name in protectionParameters && name in channelParameters) {
              protectionParameters[name] = channelParameters[name];
            }
          });
        } else if (channelSlug === 'substitution' && protection === 'bcjr_ldpc') {
          protectionParameters.pi = 0;
          protectionParameters.pd = 0;
          protectionParameters.pts = channelParameters.error_rate ?? 0.05;
        }
      }

      return {
        ...current,
        encoder,
        decoder,
        protection,
        protectionParameters,
        channel: channelSlug,
        channelParameters,
      };
    });
  }, [catalog]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen]);

  const goTo = (next) => {
    const hash = next === 'demo' ? '#demo' : next === 'settings' ? '#settings' : '#accueil';
    window.location.hash = hash;
  };

  return (
    <div className="app">
      <header className="site-header">
        <button
          type="button"
          className="menu-toggle"
          onClick={() => setMenuOpen((isOpen) => !isOpen)}
          aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
          aria-expanded={menuOpen}
          aria-controls="site-sidebar"
        >
          <i className="bi bi-list" aria-hidden="true" />
        </button>

        <div className="header-brand">
          <img src={logo} alt="Logo Drive ADN" className="header-logo" />
          <span>Drive ADN</span>
        </div>

        {menuOpen && (
          <button
            type="button"
            className="menu-overlay"
            onClick={() => setMenuOpen(false)}
            aria-label="Fermer le menu"
          />
        )}

        <nav
          id="site-sidebar"
          className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}
          aria-label="Navigation principale"
          aria-hidden={!menuOpen}
          inert={!menuOpen}
        >
          <button
            type="button"
            className="sidebar-close"
            onClick={() => setMenuOpen(false)}
            aria-label="Fermer le menu"
          >
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`nav-btn ${page === 'home' ? 'nav-btn-active' : ''}`}
            onClick={() => {
              goTo('home');
              setMenuOpen(false);
            }}
          >
            <i className={`bi ${getFileIcon('archiv')}`} aria-hidden="true" />
            Archivage
          </button>
          <button
            type="button"
            className={`nav-btn ${page === 'demo' ? 'nav-btn-active' : ''}`}
            onClick={() => {
              goTo('demo');
              setMenuOpen(false);
            }}
          >
            <i className={`bi ${getFileIcon('flask')}`} aria-hidden="true" />
            Démonstrateur
          </button>
          <div className="sidebar-spacer" aria-hidden="true" />
          <button
            type="button"
            className={`nav-btn sidebar-settings ${page === 'settings' ? 'nav-btn-active' : ''}`}
            onClick={() => {
              goTo('settings');
              setMenuOpen(false);
            }}
          >
            <i className={`bi ${getFileIcon('param')}`} aria-hidden="true" />
            Paramétrage Archivage
          </button>
        </nav>
      </header>

      <main className="content">
        {page === 'home' ? (
          <ImportPanel chainSettings={chainSettings} />
        ) : page === 'settings' ? (
          <SettingsPage
            catalog={catalog}
            settings={chainSettings}
            onSettingsChange={setChainSettings}
            onBack={() => goTo('home')}
          />
        ) : (
          <DemoPage catalog={catalog} />
        )}
      </main>

      {/*<footer className="site-footer">
        <p>Projet S9 — Stockage de données sur ADN · Démonstration pédagogique de la chaîne de transmission</p>
      </footer>*/}
      <footer className="site-footer">
        <div className="footer-content">

          <div className="footer-project">
            <h3>Projet S9 — Stockage de données sur ADN</h3>
            <p>
              3A Telecom, option I2SC, ENSEIRB-MATMECA
            </p>
          </div>

          <div className="footer-team">
            <h4>Équipe</h4>
            <p>Membres : Eoghan TRAVERSINO, Thomas TREPANT, Thomas RENAULT, Ethan GARCHERY, Reda HEDDOUN</p>
            <p>Encadrant : M. Tajan</p>
          </div>

          <div className="footer-credits">
            <h4>Crédits</h4>
            <p>
              Photographies et illustrations : à préciser
            </p>
          </div>

        </div>

        <div className="footer-bottom">
          <p>© 2026 Projet ADN — Tous droits réservés.</p>
        </div>
      </footer>
    </div>
  );
}
