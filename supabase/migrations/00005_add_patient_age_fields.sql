
ALTER TABLE patients
  ADD COLUMN age_value integer,
  ADD COLUMN age_unit  text NOT NULL DEFAULT 'Years' CHECK (age_unit IN ('Years', 'Months', 'Days'));
