import { test, expect } from '@playwright/test';
test('fails on purpose, to prove that the release gate holds', () => { expect(1).toBe(2); });
