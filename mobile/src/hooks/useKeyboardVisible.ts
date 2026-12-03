import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Vrai tant que le clavier est affiché.
 * Sert à alléger l'écran pendant la saisie (marge basse de la zone sûre, suggestions masquées…).
 */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}
