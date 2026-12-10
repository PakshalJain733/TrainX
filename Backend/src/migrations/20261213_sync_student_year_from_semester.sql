-- Sync existing students' academic year from their semester
UPDATE students
SET year = CASE
  WHEN semester REGEXP '(^|[^0-9])[12]([^0-9]|$)' THEN 'FE'
  WHEN semester REGEXP '(^|[^0-9])[34]([^0-9]|$)' THEN 'SE'
  WHEN semester REGEXP '(^|[^0-9])[56]([^0-9]|$)' THEN 'TE'
  WHEN semester REGEXP '(^|[^0-9])[78]([^0-9]|$)' THEN 'BE'
  ELSE year
END
WHERE semester REGEXP '(^|[^0-9])[1-8]([^0-9]|$)';
