# MITTE security policy

## Report privately

Email [christian@mitte.de](mailto:christian@mitte.de?subject=Sicherheit) with the project, version or link, what you observed and the possible impact. Agree on a secure channel before sharing sensitive details. Never attach credentials, member data, malware or confidential logs. Keep reports out of public issues and pull requests.

Test only in your own local environment with fictional data. Staging and production share a database. Stop immediately if you see someone else's data. Reporting an issue grants no further access.

## Before submitting a change

1. Explain the purpose, permissions and data the change reads, stores or sends to others. Review generated code and credit sources and licenses.
2. Explain new dependencies, installation scripts and network requests. Pin versions. Keep changes to approvals, workflows and permissions visible in the diff.
3. Use fictional examples. Check error messages, screenshots, test data and the full change history for secrets. Immediately report any exposure privately and arrange to revoke or rotate the affected credentials.
4. Test both authorized access and denial. Document the results and a safe rollback. Review other people's code first without credentials or a connection to a live service.

Maintainers review reports confidentially, contain the impact and test fixes before release. For possible personal data breaches, they immediately assess reporting and notification duties. Coordinate measures to protect those affected before publishing technical details.
