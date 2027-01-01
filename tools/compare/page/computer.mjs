// How the page of the new version asks the computer around it, which packages/page/web/app/computer.blood does with
// `__computer(what, signal, …)`. ../app/ours.mjs has the answers. Work that nothing may stop has no signal. Runs in the
// page before anything else.
export function computer() {
  let count = 0;
  window.__computer = async (what, signal, ...given) => {
    signal?.throwIfAborted();
    // Each question has an address of its own, so that one that is still open can be told from the others.
    const response = await fetch(`/computer?${++count}`, {
      method: 'POST',
      body: JSON.stringify([what, ...given]),
      signal,
    });
    const { value, problem } = await response.json();
    if (problem) throw new Error(problem);
    return value;
  };
}
