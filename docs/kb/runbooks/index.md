# Runbooks

Steps to operate the app.

* [Provision the server](provision.md) - Build, check, change and rebuild the Droplet, the Cloud Firewall, the Tailscale policy and the backups bucket with Terraform from the Mac, and get in through DigitalOcean's Recovery Console if Tailscale fails.
* [Deploy, roll back and rotate secrets](deploy.md) - How a push to main reaches the Droplet, how to deploy an earlier commit, the one-time GitHub and Tailscale setup, and how to rotate a secret.
* [Seed the production database](seed-production.md) - How to run the Watched company seed against production from the Mac, through an SSH tunnel, after checking that no seed name would split a Company.
* [Back up, run the restore drill and restore](restore.md) - How nightly and pre-deploy dumps are made and encrypted, the one-time setup, the restore drill on the Mac, and a full restore onto a new Droplet.
* [Compare Apify's LinkedIn search with JobSpy](apify-comparison.md) - How to run the opt-in, billed Apify comparison from the Mac, what it counts, what it costs and stores, and how to recover a held run.
