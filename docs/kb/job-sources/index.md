# Job sources

One concept per place Postings come from: access method, date semantics, rate limits and ToS risk.

* [Greenhouse board API](greenhouse.md) - One unauthenticated GET returns a whole Greenhouse board with escaped HTML descriptions; first_published is the date.
* [Lever postings API](lever.md) - One unauthenticated GET returns every posting of a Lever board; createdAt in epoch ms is the date.
* [Ashby job board API](ashby.md) - One unauthenticated GET returns an Ashby board; publishedAt resets on a republish and isRemote is not a safe sign of remote.
* [Workday career-site API](workday.md) - A POST list call pages at 20 and wraps past the total, dates need a detail call, and some tenants cap a query at 2000; RBC's robots.txt disallows its career site.
* [SmartRecruiters posting API](smartrecruiters.md) - A paged GET list of a company's postings plus one detail call for the description and URL; the Search area is judged from fullLocation, never from country.
* [Google Jobs through JobSpy](google-jobs.md) - Not polled. Google serves JobSpy a JavaScript-only page, so every search returns no rows from the Mac and the Droplet alike; a newer JobSpy has the same Google code.
