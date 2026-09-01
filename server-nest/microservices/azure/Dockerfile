FROM perl:5.30

RUN cpanm JSON \
    LWP \
    LWP::Protocol::https \
    Data::Dumper 

RUN apt-get update -y && apt-get install liblwp-protocol-https-perl -y

COPY . /usr/src/azure-service
WORKDIR /usr/src/azure-service

EXPOSE 3101

CMD [ "perl", "./azure-service.pl" ]