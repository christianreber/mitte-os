import assert from 'node:assert/strict'
import { commitLabel } from '/tmp/project/apps/expo/src/domain/development-commit.ts'

const baseCommit = process.argv[2]
const preview = commitLabel(baseCommit)
assert.equal(preview, 'Ausgangscommit ' + baseCommit.substring(0, 7))
assert.equal(commitLabel('0123456789abcdef'.repeat(2) + '01234567'), 'Ausgangscommit 0123456')
assert.equal(commitLabel('fedcba9876543210'.repeat(2) + 'fedcba98'), 'Ausgangscommit fedcba9')
process.stdout.write(preview)
