// Voice v1: press-to-talk dictation and spoken read-back, using the phone browser's own
// speech features. Nothing is acted on from speech alone: dictated words land in a field
// the owner can see and edit, and saving still needs a tap.

const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

export const voiceSupport = {
  dictation: Boolean(Recognition),
  speech: Boolean(globalThis.speechSynthesis && globalThis.SpeechSynthesisUtterance)
};

export function dictate({ lang = 'en-ZA', onText, onState }) {
  if (!Recognition) { onState?.('unsupported'); return () => {}; }
  const rec = new Recognition();
  rec.lang = lang;
  rec.interimResults = true;
  rec.continuous = false;
  let finalText = '';
  rec.onstart = () => onState?.('listening');
  rec.onerror = event => onState?.(event.error === 'not-allowed' ? 'blocked' : 'error');
  rec.onend = () => onState?.('idle');
  rec.onresult = event => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const piece = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalText += piece; else interim += piece;
    }
    onText?.((finalText + interim).trim(), Boolean(!interim));
  };
  rec.start();
  return () => rec.stop();
}

export function speak(text, { lang = 'en-ZA' } = {}) {
  if (!voiceSupport.speech) return false;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.rate = 1;
  speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking() { if (voiceSupport.speech) speechSynthesis.cancel(); }

export function briefingScript(today) {
  const lines = [today.greeting];
  today.priorities.forEach((p, i) => lines.push(`${i + 1}. ${p.title}. ${p.detail}`));
  if (today.numbers?.length) lines.push(today.numbers.map(n => `${n.label}: ${n.value}`).join('. ') + '.');
  if (today.gaps?.length) lines.push('Please note: ' + today.gaps.join(' '));
  return lines.join(' ');
}
