# The AWS command tool, with the PostgreSQL tools it needs to save and load database copies.
FROM amazon/aws-cli
RUN yum install -y -q postgresql17 && yum clean all
