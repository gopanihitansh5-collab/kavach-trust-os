'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

const LOCALE = { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN' };
const SURE = 0.75;

/* Speech through the browser.  A transcript is only sent by itself when the browser is confident;
   otherwise the customer confirms it, and typing or tapping always works. */
export default function useVoice(lang, { onSure, onUnsure }) {
  const [canListen, setCanListen] = useState(false);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [problem, setProblem] = useState('');
  const [muted, setMuted] = useState(true);
  const rec = useRef(null);
  const handlers = useRef({});
  handlers.current = { onSure, onUnsure };

  useEffect(() => {
    setCanListen(!!(window.SpeechRecognition || window.webkitSpeechRecognition));
    return () => { rec.current?.abort(); window.speechSynthesis?.cancel(); };
  }, []);

  const quiet = useCallback(() => window.speechSynthesis?.cancel(), []);
  const say = useCallback((text) => {
    const synth = window.speechSynthesis;
    if (!synth || !text) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = LOCALE[lang]; u.rate = 0.92;
    const voice = synth.getVoices().find((v) => v.lang.replace('_', '-').startsWith(lang));
    if (voice) u.voice = voice;
    synth.speak(u);
  }, [lang]);

  const stop = useCallback(() => rec.current?.stop(), []);
  const listen = useCallback(() => {
    const Engine = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Engine) return;
    quiet(); rec.current?.abort(); setHeard(''); setProblem('');
    const r = new Engine();
    let best = null;
    r.lang = LOCALE[lang]; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = (e) => {
      const last = e.results[e.results.length - 1];
      setHeard(Array.from(e.results).map((x) => x[0].transcript).join(' '));
      if (last.isFinal) best = { text: last[0].transcript.trim(), confidence: last[0].confidence || 0 };
    };
    r.onerror = (e) => { if (e.error !== 'aborted') setProblem(e.error === 'not-allowed' ? 'blocked' : 'unheard'); };
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null; setListening(false); setHeard('');
      if (best?.text) (best.confidence >= SURE ? handlers.current.onSure : handlers.current.onUnsure)(best.text);
    };
    rec.current = r;
    try { r.start(); setListening(true); } catch { setListening(false); setProblem('unheard'); }
  }, [lang, quiet]);

  return { canListen, listening, heard, problem, muted, setMuted, say, quiet, listen, stop };
}
