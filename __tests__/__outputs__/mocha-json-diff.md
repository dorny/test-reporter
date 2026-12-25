[![Tests failed](https://img.shields.io/badge/tests-2%20failed-critical)](#user-content-test-report)
# <a name="user-content-test-report"></a> Tests report
|Report|Passed|Failed|Skipped|Time|
|:---|---:|---:|---:|---:|
|[fixtures/mocha-json-diff.json](#user-content-r0)||2 ❌||3ms|
## ❌ <a id="user-content-r0" href="#user-content-r0">fixtures/mocha-json-diff.json</a>
**2** tests were completed in **3ms** with **0** passed, **2** failed and **0** skipped.
|Test suite|Passed|Failed|Skipped|Time|
|:---|---:|---:|---:|---:|
|[assertion-diff.test.js](#user-content-r0s0)||2 ❌||1ms|
### ❌ <a id="user-content-r0s0" href="#user-content-r0s0">assertion-diff.test.js</a>
```
Delivery
  ❌ hides the changed status when diffs are disabled
	expected { shipment: { …(2) } } to deeply equal { shipment: { …(2) } }
  ❌ shows the changed status
	expected { shipment: { …(2) } } to deeply equal { shipment: { …(2) } }
	
	Expected values to be strictly deep-equal:
	+ actual - expected
	
	+ '{\n  "shipment": {\n    "service": "standard"\n    "status": "waiting"\n  }\n}'
	- '{\n  "shipment": {\n    "service": "standard"\n    "status": "ready"\n  }\n}'
	
```