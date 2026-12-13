const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function viewerMarkup() {
  return `<div class="mrd-viewer">
    <div class="mrd-viewer__player" data-part="player" aria-label="Lecteur de partition">
      <button type="button" data-action="toggle" aria-label="Lire la partition">▶</button>
      <button type="button" data-action="stop" aria-label="Arrêter">■</button>
      <label data-part="tempo">Tempo <input data-role="tempo" type="number" min="30" max="208" value="80"> ♩/min</label>
      <label data-part="volume">Volume <input data-role="volume" type="range" min="0" max="100" value="70"></label>
      <label data-part="note-size">Notes <input data-role="note-size" type="range" min="10" max="36" step="1" value="16"><output data-role="note-size-value">16 px</output></label>
      <label data-part="lyric-size">Paroles <input data-role="lyric-size" type="range" min="8" max="30" step="1" value="12"><output data-role="lyric-size-value">12 px</output></label>
      <div data-part="voices" aria-label="Voix"></div>
      <label data-part="names"><input data-role="names" type="checkbox"> Noms des voix</label>
      <label data-part="pass" hidden>Paroles <select data-role="pass"><option value="1">1er passage</option><option value="2">2e passage · D.C.</option></select></label>
      <div data-part="progress"><span data-role="position">Chargement…</span><div class="mrd-viewer__track"><i data-role="fill"></i></div></div>
    </div>
    <p data-role="error" role="alert" hidden></p>
    <div class="score" data-role="score" data-mode="render" data-readonly="true" data-voice-names="hide"></div>
  </div>`;
}

export function voicesMarkup(voices, player) {
  return voices.map((voice) => {
    const muted = player.isVoiceMuted(voice.id);
    return `<label><input type="checkbox" data-voice="${esc(voice.id)}" ${muted ? '' : 'checked'}><span>${esc(voice.name)}</span></label>`;
  }).join('');
}
