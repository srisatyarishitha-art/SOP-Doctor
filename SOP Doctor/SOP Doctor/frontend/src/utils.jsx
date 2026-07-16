import React from 'react'

/**
 * Formats step description text by finding occurrences of 'e-log' or 'E-log'
 * and rendering them with a capitalized and bolded 'E' (i.e. <strong>E</strong>-log).
 */
export function formatStepDescription(text) {
  if (!text) return "";
  const regex = /\b[eE]-log\b/g;
  const parts = [];
  let lastIndex = 0;
  let match;
  
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.substring(lastIndex, match.index));
    }
    parts.push(<strong key={match.index}>E</strong>);
    parts.push("-log");
    lastIndex = regex.lastIndex;
  }
  
  if (lastIndex < text.length) {
    parts.push(text.substring(lastIndex));
  }
  
  return parts.length > 0 ? parts : text;
}
