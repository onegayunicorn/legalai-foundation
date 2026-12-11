const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;

export function initVoice({ runCommand, getSummary }) {
  const byId = (id) => document.getElementById(id);
  const mic = byId('micButton');
  const status = byId('voiceStatus');
  const transcript = byId('voiceTranscript');
  const select = byId('voiceSelect');
  let recognition = null;
  let voicesLoaded = false;
  let active = false;

  function setListening(value) {
    active = value;
    mic?.setAttribute('aria-pressed', String(value));
    mic?.classList.toggle('is-listening', value);
    byId('voiceWave')?.classList.toggle('is-active', value);
    if (status) status.textContent = value ? 'Listening — tap to stop' : t('voice.inactive');
  }

  async function loadVoices() {
    if (voicesLoaded) return;
    voicesLoaded = true;
    const sdk = window.miniappsAI;
    if (!sdk?.tts?.listVoices) return;
    try {
      let page = 1;
      let all = [];
      let result;
      do {
        result = await sdk.tts.listVoices({ page, itemsPerPage: 50 });
        all = all.concat(Array.isArray(result.voices) ? result.voices : []);
        page += 1;
      } while (result?.hasMore && page <= 5);
      if (!select) return;
      for (const voice of all) {
        if (!voice?.id) continue;
        const option = document.createElement('option');
        option.value = voice.id;
        option.textContent = `${voice.name || voice.id}${voice.language ? ` · ${voice.language}` : ''}`;
        select.append(option);
      }
      if (!all.length && select.options.length < 2) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = t('generated.ttsUnavailable');
        option.disabled = true;
        select.append(option);
      }
    } catch (error) {
      voicesLoaded = false;
      if (status) status.textContent = t('generated.ttsUnavailable');
    }
  }

  function stopRecognition() {
    if (!recognition) return;
    try { recognition.stop(); } catch (error) { /* already stopped */ }
    setListening(false);
  }

  function startRecognition() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      if (status) status.textContent = t('generated.voiceUnavailable');
      return;
    }
    try {
      recognition = new Recognition();
      recognition.lang = navigator.language || 'en-US';
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.onresult = (event) => {
        const text = event.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) transcript.textContent = text || t('voice.transcriptHint');
        if (text) runCommand(text);
      };
      recognition.onerror = () => {
        setListening(false);
        if (status) status.textContent = t('generated.voicePermission');
      };
      recognition.onend = () => setListening(false);
      recognition.start();
      setListening(true);
    } catch (error) {
      setListening(false);
      if (status) status.textContent = t('generated.voicePermission');
    }
  }

  mic?.addEventListener('click', () => active ? stopRecognition() : startRecognition());
  byId('voiceClose')?.addEventListener('click', stopRecognition);
  byId('voiceScrim')?.addEventListener('click', stopRecognition);

  byId('voiceCommandForm')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = byId('voiceCommandInput');
    const command = input?.value.trim();
    if (!command) return;
    if (transcript) transcript.textContent = command;
    runCommand(command);
    input.value = '';
  });

  document.querySelectorAll('[data-voice-command]').forEach((button) => {
    button.addEventListener('click', () => {
      const command = button.getAttribute('data-voice-command') || '';
      if (transcript) transcript.textContent = command;
      runCommand(command);
    });
  });

  byId('speakSummaryButton')?.addEventListener('click', async () => {
    const sdk = window.miniappsAI;
    const text = getSummary();
    if (!sdk?.tts?.speak || !text) {
      if (status) status.textContent = t('generated.ttsUnavailable');
      return;
    }
    try {
      const voiceId = select?.value || undefined;
      await sdk.tts.speak({ text, ...(voiceId ? { voiceId } : {}), timeoutMs: 30000 });
    } catch (error) {
      if (status) status.textContent = t('generated.ttsUnavailable');
    }
  });

  byId('stopSpeakingButton')?.addEventListener('click', async () => {
    try { await window.miniappsAI?.tts?.stop?.(); } catch (error) {
      if (status) status.textContent = t('generated.ttsUnavailable');
    }
  });

  return { loadVoices, stop: stopRecognition };
}
