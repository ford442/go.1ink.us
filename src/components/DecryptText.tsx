import { useState, useEffect } from 'react';
import useCardMotion from '../hooks/useCardMotion';
import highlightMatch from './Card/highlightMatch';

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%^&*';

interface DecryptTextProps {
  text: string;
  isHovered?: boolean;
  isVisible?: boolean;
  searchQuery?: string;
  regex?: RegExp | null;
}

const DecryptText = ({ text, isHovered, isVisible, searchQuery, regex }: DecryptTextProps) => {
  const [scrambled, setScrambled] = useState<string | null>(null);
  // Scrambled glyphs are unreadable (and read aloud by screen readers), so the
  // effect is opt-in: titles stay plain text unless card motion is enabled.
  const motion = useCardMotion();

  useEffect(() => {
    // If there's an active search query, skip the scramble to preserve highlight functionality seamlessly
    if (!motion || searchQuery || (!isHovered && !isVisible)) {
      // Avoid sync setState warning: just return, rendering handles fallback.
      return;
    }

    let iterations = 0;
    const interval = setInterval(() => {
      setScrambled(
        text
          .split('')
          .map((char, index) => {
            // Preserve spaces
            if (char === ' ') return ' ';
            if (index < iterations) return char;
            return CHARS[Math.floor(Math.random() * CHARS.length)];
          })
          .join('')
      );

      if (iterations >= text.length) clearInterval(interval);
      iterations += 1 / 2; // Speed of decryption
    }, 30);

    return () => {
      clearInterval(interval);
      setScrambled(null);
    };
  }, [motion, isHovered, isVisible, text, searchQuery]);

  return <span>{searchQuery ? highlightMatch(text, searchQuery, regex) : (!motion || !(isHovered || isVisible) ? text : (scrambled || text))}</span>;
};

export default DecryptText;
