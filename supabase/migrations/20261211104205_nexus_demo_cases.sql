-- Public Nexus fixture only. Does not read or change original SamePage data.
CREATE TABLE public.nexus_demo_cases (slug text PRIMARY KEY CHECK (slug = 'pilot-template-v1'), payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 16384));
ALTER TABLE public.nexus_demo_cases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.nexus_demo_cases FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.nexus_demo_cases TO anon;
CREATE POLICY nexus_demo_public_fixture ON public.nexus_demo_cases FOR SELECT TO anon USING (slug = 'pilot-template-v1');
INSERT INTO public.nexus_demo_cases (slug, payload) VALUES ('pilot-template-v1', $payload${
  "format": "nexus-retest/v2",
  "change": "Rename the risk section in a fictional launch checklist",
  "target": "checklist",
  "changedFeatures": [
    "risk-section"
  ],
  "nodes": [
    {
      "id": "checklist",
      "title": "Launch checklist"
    },
    {
      "id": "review",
      "title": "Release review guide"
    },
    {
      "id": "handoff",
      "title": "Weekend handoff"
    },
    {
      "id": "welcome",
      "title": "Team welcome page"
    }
  ],
  "edges": [
    {
      "from": "review",
      "to": "checklist",
      "feature": "risk-section",
      "source": "The sample review guide refers to the old risk section heading."
    },
    {
      "from": "handoff",
      "to": "review",
      "source": "The sample handoff includes required steps from the review guide."
    },
    {
      "from": "welcome",
      "to": "checklist",
      "feature": "template-link",
      "source": "The welcome page links to the checklist without using the section heading."
    }
  ]
}$payload$::jsonb);
