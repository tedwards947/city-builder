// The folded toolbar's button shows the armed tool's own icon (ui/hudCollapse.ts).
import { describe, it, expect } from 'vitest';
import { toolIcon } from '../ui/hudCollapse';
import { TOOLBAR } from '../ui/Toolbar';

describe('folded toolbar button', () => {
  it('shows the icon the toolbar gives the armed tool, family members included', () => {
    expect(toolIcon('bulldoze')).toBe('bulldoze');
    expect(toolIcon('zoneR')).toBe('res');
    expect(toolIcon('avenue')).toBe('avenue');   // a road family member, not the family's face
  });

  it('shows nothing for no tool, so the button falls back to the menu icon', () => {
    expect(toolIcon('none')).toBeNull();
  });

  it('every tool on the toolbar has an icon', () => {
    for (const e of TOOLBAR) {
      if (e === 'sep') continue;
      for (const i of 'family' in e ? e.items : [e]) if (i.tool && i.tool !== 'none') expect(toolIcon(i.tool)).toBe(i.icon);
    }
  });
});
