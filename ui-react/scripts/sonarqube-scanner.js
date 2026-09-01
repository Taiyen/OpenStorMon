const scanner = require('sonarqube-scanner');
scanner(
  {
    serverUrl: "http://10.22.11.5:9000",
    //login: "admin",
    //password: "ibm4you",
    options: {
      'sonar.projectName': 'React UI for XorMon',
      "sonar.sources": "./src",
      "sonar.login": 'admin',
      "sonar.password": "ibm4you"
    },
  },
  () => process.exit()
);