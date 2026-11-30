import assert from 'node:assert/strict';

/** Read the body only when it needs to explain a failed status assertion. */
export async function assertHttpStatus(response: Response, expected: number) {
  if (response.status !== expected) {
    assert.equal(response.status, expected, await response.text());
  }
}
