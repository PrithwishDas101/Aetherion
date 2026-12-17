function Loader() {
  return (
    <div
      className="aetherion-loading-overlay"
      role="status"
      aria-live="polite"
      aria-label="Loading"
    >
      <div className="aetherion-loading-spinner" aria-hidden="true">
        <span className="aetherion-spinner-ring aetherion-spinner-ring-one" />
        <span className="aetherion-spinner-ring aetherion-spinner-ring-two" />
        <span className="aetherion-spinner-ring aetherion-spinner-ring-three" />
        <span className="aetherion-spinner-center" />
      </div>
    </div>
  );
}

export default Loader;
