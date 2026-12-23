import { useEffect, useState } from 'react';
import { fetchCatalog } from './lib/api';
import ImportPanel from './components/ImportPanel';
import DemoPage from './components/DemoPage';
import logo from './components/dna_logo.png';

import { getFileIcon } from './components/ImportPanel';

export default function App() {
  const [page, setPage] = useState('home');
  const [catalog, setCatalog] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);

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
      setPage(window.location.hash === '#demo' ? 'demo' : 'home');
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen]);

  const goTo = (next) => {
    window.location.hash = next === 'demo' ? '#demo' : '#accueil';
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
            <i className={`bi ${getFileIcon('param')}`} aria-hidden="true" />
            Paramétrage
          </button>
        </nav>
      </header>

      <main className="content">
        {page === 'home' ? (
          <>
            <section className="card home-hero">
              <h2>Bienvenue drive ADN</h2>
              <p>
                Déposez un fichier ci-dessous pour qu'il soit stocké sur le drive
              </p>
            </section>

            <ImportPanel />
          </>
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
