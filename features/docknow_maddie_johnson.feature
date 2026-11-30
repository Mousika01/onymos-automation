@docknow @maddie_johnson
Feature: DocKnow Reference Data Verification for Maddie Johnson

  As a QA Automation Engineer
  I want to verify DocKnow document digitization against reference data for Maddie Johnson
  So that all sections, form field inspect IDs, loaded data, and Magic Wand suggestions are validated automatically

  Background:
    Given I navigate to DocKnow portal and login with Microsoft account
    And I ensure the "North Valley Medical Center" folder is pinned and accessible

  @reference_validation
  Scenario: Validate Maddie Johnson digitized form sections, fields by ID, and Magic Wand suggestions
    When I open the folder "North Valley Medical Center"
    And I click Analyze on document "Maddie Johnson - 07.22.2010"
    Then the Document View should render
    When I click "Digitize this Form"
    Then the Digitized Form should display with patient fields and action buttons
    And I validate all sections against the reference data
    And I validate all form fields by their inspect ID against the reference data
    When I activate the Magic Wand mode
    Then I verify the Magic Wand loads suggested info matching the supporting document details
