// Starts downloading + parsing the neural net immediately at page load,
// in parallel with the camera permission prompt, instead of after it.

export function preloadNeuralNet(path) {
  return fetch(path).then((r) => {
    if (!r.ok) throw new Error('NN download failed: ' + r.status);
    return r.json();
  });
}
