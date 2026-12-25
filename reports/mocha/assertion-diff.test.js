const {assert, config} = require('chai')

describe('Delivery', () => {
  const actual = {shipment: {service: 'standard', status: 'waiting'}}
  const expected = {shipment: {service: 'standard', status: 'ready'}}

  it('shows the changed status', () => {
    assert.deepEqual(actual, expected)
  })

  it('hides the changed status when diffs are disabled', () => {
    const showDiff = config.showDiff
    try {
      config.showDiff = false
      assert.deepEqual(actual, expected)
    } finally {
      config.showDiff = showDiff
    }
  })
})
