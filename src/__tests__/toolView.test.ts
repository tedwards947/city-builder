import { describe, it, expect } from 'vitest';
import { ToolView } from '../ui/toolView';

describe('the view a service tool opens (ui/toolView.ts)', () => {
  it('opens the coverage view for each service and its capstone, and closes it with the tool', () => {
    for (const [tool, view] of [['police', 'police'], ['policeHq', 'police'], ['fire', 'fireCover'], ['fireHq', 'fireCover'],
      ['school', 'school'], ['university', 'school'], ['hospital', 'health'], ['generalHospital', 'health']] as const) {
      const v = new ToolView();
      expect(v.toolPicked(tool, 'none')).toBe(view);
      expect(v.auto).toBe(true);
      expect(v.toolPicked('none', view)).toBe('none');
      expect(v.auto).toBe(false);
    }
  });

  it('switches between service tools, then goes back to the view the player had', () => {
    const v = new ToolView();
    expect(v.toolPicked('police', 'traffic')).toBe('police');
    expect(v.toolPicked('school', 'police')).toBe('school');
    expect(v.toolPicked('road', 'school')).toBe('traffic');
  });

  it("keeps the player's own view when it is the tool's one already", () => {
    const v = new ToolView();
    expect(v.toolPicked('police', 'police')).toBe('police');
    expect(v.auto).toBe(false);
    expect(v.toolPicked('fire', 'police')).toBe('fireCover');
    expect(v.toolPicked('none', 'fireCover')).toBe('police');
  });

  it('stays off once turned off, until the tool is picked again', () => {
    const v = new ToolView();
    v.toolPicked('school', 'crime');
    v.viewPicked();   // turned off
    expect(v.toolPicked('none', 'none')).toBe('none');
    expect(v.toolPicked('school', 'none')).toBe('school');
  });

  it('leaves alone a view the player opens while placing, and other tools', () => {
    const v = new ToolView();
    v.toolPicked('hospital', 'none');
    v.viewPicked();   // the crime view, say
    expect(v.toolPicked('road', 'crime')).toBe('crime');
    expect(v.toolPicked('park', 'landValue')).toBe('landValue');
    expect(v.auto).toBe(false);
  });
});
