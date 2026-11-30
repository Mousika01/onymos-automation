@docknow @casey_fossum
Feature: DocKnow Reference Data Verification for Casey Fossum

  As a QA Automation Engineer
  I want to verify DocKnow document digitization against reference data for Casey Fossum
  So that all form fields by ID, pre-analysis data, and alerts are validated automatically

  Background:
    Given I navigate to DocKnow portal and login with Microsoft account
    And I ensure the "North Valley Medical Center" folder is pinned and accessible

  @reference_validation
  Scenario: Validate Casey Fossum digitized form sections and fields by ID
    When I open the folder "North Valley Medical Center"
    And I click Analyze on document "Casey Fossum"
    Then the Document View should render
    When I click "Digitize this Form"
    Then the Digitized Form should display with patient fields and action buttons
    And I validate all form fields by their inspect ID against the reference data
