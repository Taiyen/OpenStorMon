
- Keep as dev only in the first phase.

Testing ideas

simplest should be:
- core functions coverage
- several modules have specfic expected behaviour (len(IN)=len(OUT))
- few important objects
- DB: SQLAlchemy allows in-memory mocks
    - It could be used together with running mock API to validate expected workflows
- API - simple-to-verify endpoints, check exceptions, performance...
- Predictive: mock data (line, simple patterns)
- Predictive: compute error metric for specific loads, then test error < reasonable threshold
- Detection: test clearly anomalous labeled data

TODO: ove jupyter checks to unittests

DETECTION
- transformations



