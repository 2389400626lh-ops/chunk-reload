// Stand-in for `import "chunk-reload/install"` so the demo works before publish.
// That export is src/install-entry.ts, which calls installChunkReload from src/install.ts.
import "../../src/install-entry.ts";

const flag = document.querySelector("#flag");
if (flag) {
  const value = sessionStorage.getItem("chunk-reload:once") ?? "";
  flag.textContent = "Reload flag: " + value;
}

const button = document.querySelector("#simulate");
button?.addEventListener("click", () => {
  const error = new Error("Loading chunk 99 failed.");
  error.name = "ChunkLoadError";
  // A second click after reload must NOT reload again.
  window.dispatchEvent(new ErrorEvent("error", { error, message: error.message }));
});
