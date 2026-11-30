require('dotenv').config();

module.exports = {
  default: {
    paths: ['features/**/*.feature'],
    require: ['step_definitions/**/*.js'],
    format: [
      'summary',
      ['html', 'cucumber-report.html']
    ],
    formatOptions: {
      snippetInterface: 'async-await'
    },
    timeout: 120000
  }
};
