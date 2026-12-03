export default function App() {
  return (
    <main className="workspace">
      <header className="topbar">
        <a className="wordmark" href="/" aria-label="KAPOTAB, accueil">
          <span className="wordmark-mark" aria-hidden="true">K</span>
          <span>KAPOTAB</span>
        </a>
        <span className="environment">ENVIRONNEMENT DE DÉVELOPPEMENT</span>
      </header>

      <section className="intro" aria-labelledby="page-title">
        <p className="eyebrow">GESTION COOPÉRATIVE</p>
        <h1 id="page-title">KAPOTAB</h1>
        <p className="description">Une base claire pour les opérations de la coopérative.</p>
      </section>

      <footer className="statusbar">
        <span className="status-dot" aria-hidden="true" />
        <span>Fondation du projet</span>
        <span className="status-divider" aria-hidden="true" />
        <span>Aucun module financier activé</span>
      </footer>
    </main>
  );
}