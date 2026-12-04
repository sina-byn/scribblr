import { useReducer } from 'react';
import { createDocument } from '../lib/signature.ts';
import type { InkSettings, PlaybackSettings, SignatureDocument, Stroke } from '../lib/signature.ts';

type State = { document: SignatureDocument; redo: Stroke[]; inputEpoch: number };
type Action =
  | { type: 'stroke'; stroke: Stroke }
  | { type: 'undo' | 'redo' | 'clear' }
  | { type: 'ink'; ink: Partial<InkSettings> }
  | { type: 'playback'; playback: Partial<PlaybackSettings> }
  | { type: 'padding'; padding: number }
  | { type: 'load'; document: SignatureDocument };

export function signatureReducer(state: State, action: Action): State {
  const document = state.document;
  switch (action.type) {
    case 'stroke':
      return {
        ...state,
        document: { ...document, strokes: [...document.strokes, action.stroke] },
        redo: [],
      };
    case 'undo': {
      const stroke = document.strokes.at(-1);
      if (!stroke) return state;
      return {
        document: { ...document, strokes: document.strokes.slice(0, -1) },
        redo: [...state.redo, stroke],
        inputEpoch: state.inputEpoch + 1,
      };
    }
    case 'redo': {
      const stroke = state.redo.at(-1);
      if (!stroke) return state;
      return {
        document: { ...document, strokes: [...document.strokes, stroke] },
        redo: state.redo.slice(0, -1),
        inputEpoch: state.inputEpoch + 1,
      };
    }
    case 'clear':
      return { document: { ...document, strokes: [] }, redo: [], inputEpoch: state.inputEpoch + 1 };
    case 'ink':
      return { ...state, document: { ...document, ink: { ...document.ink, ...action.ink } } };
    case 'playback':
      return {
        ...state,
        document: { ...document, playback: { ...document.playback, ...action.playback } },
      };
    case 'padding':
      return { ...state, document: { ...document, padding: action.padding } };
    case 'load':
      return { document: action.document, redo: [], inputEpoch: state.inputEpoch + 1 };
  }
}

export function useSignature() {
  const [state, dispatch] = useReducer(signatureReducer, undefined, () => ({
    document: createDocument(),
    redo: [],
    inputEpoch: 0,
  }));
  return { ...state, dispatch };
}
