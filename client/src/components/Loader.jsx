function Loader() {
  return (
    <div
      className="aetherion-loading-overlay"
      role="status"
      aria-live="polite"
      aria-label="Aetherion is loading"
    >
      <div className="aetherion-loading-card">
        <div className="aetherion-loading-mark" aria-hidden="true">
          <span className="aetherion-loading-orbit aetherion-loading-orbit-one" />
          <span className="aetherion-loading-orbit aetherion-loading-orbit-two" />
          <span className="aetherion-loading-orbit aetherion-loading-orbit-three" />
          <span className="aetherion-loading-core">A</span>
        </div>
        <p className="aetherion-loading-wordmark">AETHERION</p>
        <div className="aetherion-loading-caption">
          <span>Preparing your space</span>
          <span className="aetherion-loading-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </div>
      </div>
    </div>
  );
}

export default Loader;
