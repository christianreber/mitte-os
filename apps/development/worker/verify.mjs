import assert from 'node:assert/strict'
import { commitLabel } from '/tmp/project/apps/expo/src/domain/development-commit.ts'

const [, , baseCommit, variant] = process.argv
assert.ok(['basis', 'original'].includes(variant))
const basis = variant === 'basis'
const preview = commitLabel(baseCommit)
assert.equal(preview, basis ? 'Basis ' + baseCommit.substring(0, 10) : 'Ausgangscommit ' + baseCommit.substring(0, 7))
assert.equal(commitLabel('0123456789abcdef'.repeat(2) + '01234567'), basis ? 'Basis 0123456789' : 'Ausgangscommit 0123456')
assert.equal(commitLabel('fedcba9876543210'.repeat(2) + 'fedcba98'), basis ? 'Basis fedcba9876' : 'Ausgangscommit fedcba9')
process.stdout.write(preview)
